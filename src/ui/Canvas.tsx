import React, { useRef, useEffect, useState, useCallback, useImperativeHandle, forwardRef } from 'react';
import {
  TextureInfo,
  createTextureFromSource,
  probeGpuCapabilities,
  GpuCaps,
} from '../gl';
import { runGpuSelfTest } from '../gl/selfTest';
import { compositor, CompositorDiagnostics } from '../layers/compositor';
import { layerStore } from '../layers/store';
import {
  Image as ImageIcon,
  UploadCloud,
  Sparkles,
  AlertTriangle,
  Info,
} from 'lucide-react';

export interface CanvasHandle {
  getGlContext: () => WebGL2RenderingContext | null;
}

interface CanvasProps {
  onImageDimensionsChange?: (dim: { width: number; height: number } | undefined) => void;
  openFileDialogTrigger: number;
}

export const Canvas = forwardRef<CanvasHandle, CanvasProps>(function Canvas(
  { onImageDimensionsChange, openFileDialogTrigger },
  ref
) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // WebGL context and resources
  const glRef = useRef<WebGL2RenderingContext | null>(null);
  const textureRef = useRef<TextureInfo | null>(null);
  const currentBlobRef = useRef<Blob | null>(null);

  // Dirty-flag on-demand render controls
  const isDirtyRef = useRef<boolean>(false);
  const rafIdRef = useRef<number | null>(null);

  // Telemetry & diagnostics state
  const [renderStatus, setRenderStatus] = useState<'idle' | 'rendering'>('idle');
  const [diagnostics, setDiagnostics] = useState<CompositorDiagnostics>({
    glCallCount: 0,
    activeTexturesCount: 0,
    activeFboCount: 0,
    lastRenderDurationMs: 0,
    proxyResolution: { width: 0, height: 0 },
    prefixCacheHit: false,
  });
  const [hasImage, setHasImage] = useState<boolean>(false);
  const [isContextLost, setIsContextLost] = useState<boolean>(false);
  const [gpuCaps, setGpuCaps] = useState<GpuCaps | null>(null);
  const [downscaleNotice, setDownscaleNotice] = useState<string | null>(null);

  // Expose WebGL context via ref for dev tools (self-test & context-loss simulation)
  useImperativeHandle(ref, () => ({
    getGlContext: () => glRef.current,
  }));

  // Track file open triggers from topbar
  useEffect(() => {
    if (openFileDialogTrigger > 0) {
      handleOpenDialog();
    }
  }, [openFileDialogTrigger]);

  /**
   * On-Demand Render Execution
   * Driven exclusively by markDirty()
   */
  const executeRender = useCallback(() => {
    rafIdRef.current = null;
    isDirtyRef.current = false;

    const gl = glRef.current;
    const canvas = canvasRef.current;
    if (!gl || !canvas || gl.isContextLost()) {
      setRenderStatus('idle');
      return;
    }

    setRenderStatus('rendering');

    // Resize canvas buffer dimensions to physical display pixels
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const displayWidth = Math.floor(canvas.clientWidth * dpr);
    const displayHeight = Math.floor(canvas.clientHeight * dpr);

    if (canvas.width !== displayWidth || canvas.height !== displayHeight) {
      canvas.width = displayWidth;
      canvas.height = displayHeight;
    }

    // Clear background to dark theme color #0b1017
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0.043, 0.063, 0.090, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    // Execute multi-pass layer composition
    const stack = layerStore.getState();
    compositor.render(stack, canvas.width, canvas.height);

    setDiagnostics(compositor.diagnostics);
    setRenderStatus('idle');
  }, []);

  /**
   * Schedules exactly one render frame on the next animation tick.
   */
  const markDirty = useCallback(() => {
    if (isDirtyRef.current) return;
    isDirtyRef.current = true;

    if (rafIdRef.current === null) {
      rafIdRef.current = requestAnimationFrame(executeRender);
    }
  }, [executeRender]);

  /**
   * Unified Image Ingestion Pipeline
   * Decodes blob with EXIF-aware imageOrientation: 'from-image' and strict color preservation.
   * Uploads as SRGB8_ALPHA8 texture into LayerCompositor.
   */
  const decodeAndUploadBlob = useCallback(
    async (blob: Blob) => {
      const gl = glRef.current;
      if (!gl || gl.isContextLost()) return;

      currentBlobRef.current = blob;
      const maxTexSize = (gl.getParameter(gl.MAX_TEXTURE_SIZE) as number) || 4096;

      try {
        // EXIF-aware orientation decoding with no color alterations
        let bitmap = await createImageBitmap(blob, {
          imageOrientation: 'from-image',
          colorSpaceConversion: 'none',
          premultiplyAlpha: 'none',
        });

        // Downscale check against GPU limits
        if (bitmap.width > maxTexSize || bitmap.height > maxTexSize) {
          const scale = Math.min(maxTexSize / bitmap.width, maxTexSize / bitmap.height);
          const newWidth = Math.floor(bitmap.width * scale);
          const newHeight = Math.floor(bitmap.height * scale);

          setDownscaleNotice(
            `Image resolution (${bitmap.width}×${bitmap.height}) exceeded GPU maximum texture size (${maxTexSize}px). Downscaled to ${newWidth}×${newHeight}.`
          );

          bitmap.close();

          bitmap = await createImageBitmap(blob, {
            imageOrientation: 'from-image',
            resizeWidth: newWidth,
            resizeHeight: newHeight,
            resizeQuality: 'high',
            colorSpaceConversion: 'none',
            premultiplyAlpha: 'none',
          });
        } else {
          setDownscaleNotice(null);
        }

        // Explicit GPU cleanup of previous base texture
        if (textureRef.current) {
          textureRef.current.destroy();
          textureRef.current = null;
        }

        // Upload as SRGB8_ALPHA8 with mipmaps for physical linear-light sampling
        const tex = createTextureFromSource(gl, bitmap, {
          internalFormat: gl.SRGB8_ALPHA8,
          generateMipmaps: true,
          filter: 'linear',
        });
        textureRef.current = tex;
        setHasImage(true);

        const width = bitmap.width;
        const height = bitmap.height;

        compositor.setBaseTexture(tex.texture, width, height);

        if (onImageDimensionsChange) {
          onImageDimensionsChange({ width, height });
        }

        bitmap.close();
        markDirty();
      } catch (err) {
        console.error('Failed to decode and upload image:', err);
      }
    },
    [markDirty, onImageDimensionsChange]
  );

  /**
   * File open handling via Rust command `read_image_bytes` (desktop) or file input (browser)
   */
  const handleOpenDialog = useCallback(async () => {
    try {
      const isTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
      if (isTauri) {
        const { open } = await import('@tauri-apps/plugin-dialog');
        const { invoke } = await import('@tauri-apps/api/core');

        const selected = await open({
          multiple: false,
          filters: [
            {
              name: 'Images',
              extensions: ['png', 'jpg', 'jpeg', 'webp', 'avif', 'bmp'],
            },
          ],
        });

        if (selected) {
          const filePath =
            typeof selected === 'string'
              ? selected
              : (selected as { path?: string }).path;

          if (filePath) {
            const bytes = await invoke<number[]>('read_image_bytes', { path: filePath });
            const u8 = new Uint8Array(bytes);
            const blob = new Blob([u8]);
            await decodeAndUploadBlob(blob);
            return;
          }
        }
      } else {
        fileInputRef.current?.click();
      }
    } catch (err) {
      console.warn('Tauri open dialog / read_image_bytes fallback:', err);
      fileInputRef.current?.click();
    }
  }, [decodeAndUploadBlob]);

  const handleFileInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await decodeAndUploadBlob(file);
    e.target.value = '';
  };

  const handleLoadSample = useCallback(() => {
    const sampleCanvas = document.createElement('canvas');
    sampleCanvas.width = 1920;
    sampleCanvas.height = 1080;
    const ctx = sampleCanvas.getContext('2d');
    if (!ctx) return;

    const grad = ctx.createLinearGradient(0, 0, 1920, 1080);
    grad.addColorStop(0, '#0c1929');
    grad.addColorStop(0.35, '#1e293b');
    grad.addColorStop(0.7, '#ff5e3a');
    grad.addColorStop(1, '#ff8a4c');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1920, 1080);

    ctx.lineWidth = 3;
    for (let i = 0; i < 28; i++) {
      ctx.beginPath();
      ctx.arc(
        960 + Math.sin(i * 0.4) * 200,
        540 + Math.cos(i * 0.4) * 120,
        80 + i * 22,
        0,
        Math.PI * 2
      );
      ctx.strokeStyle = `rgba(255, 255, 255, ${0.03 + (i % 3) * 0.04})`;
      ctx.stroke();
    }

    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.font = 'bold 72px sans-serif';
    ctx.fillText('SENTRY PHOTO / GENERATIVE ART', 160, 480);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.font = '32px sans-serif';
    ctx.fillText('WebGL2 RGBA16F Multi-Pass Compositor • 1920 × 1080', 160, 550);

    sampleCanvas.toBlob((blob) => {
      if (blob) {
        decodeAndUploadBlob(blob);
      }
    }, 'image/png');
  }, [decodeAndUploadBlob]);

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith('image/')) {
      await decodeAndUploadBlob(file);
    }
  };

  // Initialize WebGL2 context, compositor, and store listeners
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: true,
      depth: false,
      stencil: false,
      premultipliedAlpha: false,
      powerPreference: 'high-performance',
    });

    if (!gl) {
      console.error('WebGL2 is not supported on this device.');
      return;
    }

    glRef.current = gl;

    // Hardware capability probe
    const caps = probeGpuCapabilities(gl);
    setGpuCaps(caps);

    // Initialize Layer Compositor engine
    compositor.initialize(gl);

    if (import.meta.env.DEV) {
      (window as unknown as Record<string, unknown>).__SENTRY_DEV__ = {
        gl,
        compositor,
        layerStore,
        probeGpuCapabilities: () => probeGpuCapabilities(gl),
        runGpuSelfTest: () => runGpuSelfTest(gl),
        loadSample: handleLoadSample,
      };
    }

    // Subscribe to LayerStore dirty notifications outside React
    const unsubscribeStore = layerStore.onDirty(() => {
      markDirty();
    });

    // Context Loss & Restoration Handling
    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setIsContextLost(true);

      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      isDirtyRef.current = false;
      setRenderStatus('idle');

      textureRef.current = null;
      compositor.dispose();

      console.warn('WebGL context lost! Rendering suspended until recovery.');
    };

    const handleContextRestored = () => {
      console.info('WebGL context restored! Rebuilding GPU pipelines and textures...');
      setIsContextLost(false);

      if (gl) {
        compositor.initialize(gl);
      }

      const blob = currentBlobRef.current;
      if (blob) {
        decodeAndUploadBlob(blob);
      } else {
        markDirty();
      }
    };

    canvas.addEventListener('webglcontextlost', handleContextLost, false);
    canvas.addEventListener('webglcontextrestored', handleContextRestored, false);

    // Initial render trigger
    markDirty();

    // ResizeObserver for canvas resize
    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && containerRef.current) {
      resizeObserver = new ResizeObserver(() => {
        markDirty();
      });
      resizeObserver.observe(containerRef.current);
    }

    const handleWindowResize = () => {
      markDirty();
    };
    window.addEventListener('resize', handleWindowResize);

    return () => {
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
      }
      unsubscribeStore();
      canvas.removeEventListener('webglcontextlost', handleContextLost);
      canvas.removeEventListener('webglcontextrestored', handleContextRestored);
      window.removeEventListener('resize', handleWindowResize);
      if (resizeObserver) {
        resizeObserver.disconnect();
      }

      if (textureRef.current) {
        textureRef.current.destroy();
        textureRef.current = null;
      }
      compositor.dispose();
    };
  }, [decodeAndUploadBlob, markDirty]);

  return (
    <div
      ref={containerRef}
      className="canvas-area"
      onDragOver={handleDragOver}
      onDrop={handleDrop}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png, image/jpeg, image/webp, image/avif, image/gif, image/bmp"
        style={{ display: 'none' }}
        onChange={handleFileInputChange}
      />

      <canvas ref={canvasRef} className="gl-canvas" />

      {/* Non-blocking GPU context lost notification */}
      {isContextLost && (
        <div className="context-lost-badge" role="status">
          <AlertTriangle size={14} />
          <span>GPU context lost, recovering...</span>
        </div>
      )}

      {/* Downscale notice */}
      {downscaleNotice && (
        <div className="downscale-notice" role="alert">
          <Info size={14} />
          <span>{downscaleNotice}</span>
          <button
            onClick={() => setDownscaleNotice(null)}
            className="downscale-dismiss-btn"
          >
            ×
          </button>
        </div>
      )}

      {/* RGBA16F FBO Incomplete Warning */}
      {gpuCaps && !gpuCaps.isRgba16fFboSupported && (
        <div className="fbo-warning-badge" role="alert">
          <AlertTriangle size={14} />
          <span>Warning: RGBA16F FBO not complete ({gpuCaps.fboStatusText})</span>
        </div>
      )}

      {/* Live Compositor Telemetry Badge: Render ms + Idle state (zero fake FPS) */}
      <div className="telemetry-badge">
        <div className="telemetry-item">
          <span className="telemetry-label">Render</span>
          <span className="telemetry-value accent">{diagnostics.lastRenderDurationMs}ms</span>
        </div>
        <div className="telemetry-item">
          <span className="telemetry-label">State</span>
          <span
            className="telemetry-value"
            style={{ color: renderStatus === 'idle' ? '#10b981' : 'var(--accent)' }}
          >
            {renderStatus}
          </span>
        </div>
        {hasImage && (
          <div className="telemetry-item">
            <span className="telemetry-label">Proxy</span>
            <span className="telemetry-value" style={{ color: 'var(--text-secondary)' }}>
              {diagnostics.proxyResolution.width}×{diagnostics.proxyResolution.height}
            </span>
          </div>
        )}
        <div className="telemetry-item">
          <span className="telemetry-label">GL Calls</span>
          <span className="telemetry-value" style={{ color: 'var(--text-muted)' }}>
            {diagnostics.glCallCount}
          </span>
        </div>
      </div>

      {/* Empty State */}
      {!hasImage && (
        <div className="canvas-empty-state">
          <div className="empty-icon-wrap">
            <UploadCloud size={28} />
          </div>
          <h2 className="canvas-empty-title">Ready for Multi-Layer Compositing</h2>
          <p className="canvas-empty-desc">
            Open an image from disk to initialize the linear RGBA16F layer engine,
            or run the demo sample to test real-time effects and blend modes.
          </p>
          <div className="empty-btn-group">
            <button className="primary-btn" onClick={handleOpenDialog}>
              <ImageIcon size={15} />
              <span>Open Image</span>
            </button>
            <button className="secondary-btn" onClick={handleLoadSample}>
              <Sparkles size={15} style={{ color: 'var(--accent)' }} />
              <span>Demo Sample</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
});
