import React, { useRef, useEffect, useState, useCallback } from 'react';
import {
  createFullscreenQuad,
  QuadGeometry,
  createPassthroughRenderer,
  PassthroughRenderer,
  createTextureFromSource,
  TextureInfo,
  probeGpuCapabilities,
  GpuCaps,
} from '../gl';
import {
  Image as ImageIcon,
  UploadCloud,
  Sparkles,
  AlertTriangle,
  Info,
} from 'lucide-react';

interface CanvasProps {
  onImageDimensionsChange?: (dim: { width: number; height: number } | undefined) => void;
  openFileDialogTrigger: number;
}

export const Canvas: React.FC<CanvasProps> = ({
  onImageDimensionsChange,
  openFileDialogTrigger,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // WebGL context and resources
  const glRef = useRef<WebGL2RenderingContext | null>(null);
  const quadRef = useRef<QuadGeometry | null>(null);
  const rendererRef = useRef<PassthroughRenderer | null>(null);
  const textureRef = useRef<TextureInfo | null>(null);
  const currentBlobRef = useRef<Blob | null>(null);

  // Dirty-flag on-demand render controls
  const isDirtyRef = useRef<boolean>(false);
  const rafIdRef = useRef<number | null>(null);

  // Telemetry & state
  const [renderStatus, setRenderStatus] = useState<'idle' | 'rendering'>('idle');
  const [lastFrameTimeMs, setLastFrameTimeMs] = useState<number>(0);
  const [hasImage, setHasImage] = useState<boolean>(false);
  const [isContextLost, setIsContextLost] = useState<boolean>(false);
  const [gpuCaps, setGpuCaps] = useState<GpuCaps | null>(null);
  const [downscaleNotice, setDownscaleNotice] = useState<string | null>(null);
  const [renderResolution, setRenderResolution] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });

  // Track file open triggers from topbar
  useEffect(() => {
    if (openFileDialogTrigger > 0) {
      handleOpenDialog();
    }
  }, [openFileDialogTrigger]);

  /**
   * On-Demand Render Execution
   * Only executes when scheduled via markDirty()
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
    const tStart = performance.now();

    // Adjust canvas buffer dimensions to match physical display size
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

    // Render image if texture and pipeline available
    const texture = textureRef.current;
    const quad = quadRef.current;
    const renderer = rendererRef.current;

    if (texture && quad && renderer) {
      renderer.render(
        texture.texture,
        quad,
        canvas.width,
        canvas.height,
        texture.width,
        texture.height,
        'contain'
      );
    }

    const tEnd = performance.now();
    const frameDuration = parseFloat((tEnd - tStart).toFixed(2));
    setLastFrameTimeMs(frameDuration);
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
   * Unified Image Upload Pipeline:
   * Decodes any image Blob via createImageBitmap (no color space conversion, no premultiply),
   * checks gl.MAX_TEXTURE_SIZE, downscales if necessary, and uploads directly to WebGL2 texture.
   */
  const decodeAndUploadBlob = useCallback(
    async (blob: Blob) => {
      const gl = glRef.current;
      if (!gl || gl.isContextLost()) return;

      currentBlobRef.current = blob;
      const maxTexSize = (gl.getParameter(gl.MAX_TEXTURE_SIZE) as number) || 4096;

      try {
        // Initial decode with strict color and alpha preservation
        let bitmap = await createImageBitmap(blob, {
          colorSpaceConversion: 'none',
          premultiplyAlpha: 'none',
        });

        // Check if downscale is required
        if (bitmap.width > maxTexSize || bitmap.height > maxTexSize) {
          const scale = Math.min(maxTexSize / bitmap.width, maxTexSize / bitmap.height);
          const newWidth = Math.floor(bitmap.width * scale);
          const newHeight = Math.floor(bitmap.height * scale);

          setDownscaleNotice(
            `Image resolution (${bitmap.width}×${bitmap.height}) exceeded GPU maximum texture size (${maxTexSize}px). Downscaled to ${newWidth}×${newHeight}.`
          );

          // Free oversized bitmap before re-decoding
          bitmap.close();

          bitmap = await createImageBitmap(blob, {
            resizeWidth: newWidth,
            resizeHeight: newHeight,
            resizeQuality: 'high',
            colorSpaceConversion: 'none',
            premultiplyAlpha: 'none',
          });
        } else {
          setDownscaleNotice(null);
        }

        // Explicit GPU cleanup of old texture
        if (textureRef.current) {
          textureRef.current.destroy();
          textureRef.current = null;
        }

        // Upload to WebGL2 texture directly from ImageBitmap
        const tex = createTextureFromSource(gl, bitmap, { flipY: true, filter: 'linear' });
        textureRef.current = tex;
        setHasImage(true);
        const width = bitmap.width;
        const height = bitmap.height;
        setRenderResolution({ width, height });

        if (onImageDimensionsChange) {
          onImageDimensionsChange({ width, height });
        }

        // Free CPU memory from bitmap now that GPU texture is populated
        bitmap.close();

        // Trigger on-demand render
        markDirty();
      } catch (err) {
        console.error('Failed to decode and upload image bitmap:', err);
      }
    },
    [markDirty, onImageDimensionsChange]
  );

  /**
   * File open handling:
   * In Tauri desktop: reads image bytes via Rust command `read_image_bytes`, creates Blob,
   * and routes through decodeAndUploadBlob (no webview file-access scope needed).
   * In browser fallback: triggers native file input which feeds the same decodeAndUploadBlob.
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
            // Read image binary directly on the Rust side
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

  // Handle standard HTML file input
  const handleFileInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await decodeAndUploadBlob(file);
    e.target.value = '';
  };

  // Generate a procedural sample art image (converted to Blob to share unified upload path)
  const handleLoadSample = useCallback(() => {
    const sampleCanvas = document.createElement('canvas');
    sampleCanvas.width = 1920;
    sampleCanvas.height = 1080;
    const ctx = sampleCanvas.getContext('2d');
    if (!ctx) return;

    // Atmospheric deep generative art gradient
    const grad = ctx.createLinearGradient(0, 0, 1920, 1080);
    grad.addColorStop(0, '#0c1929');
    grad.addColorStop(0.35, '#1e293b');
    grad.addColorStop(0.7, '#ff5e3a');
    grad.addColorStop(1, '#ff8a4c');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1920, 1080);

    // Dynamic geometric rings and light curves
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

    // Modern typography badge on canvas
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.font = 'bold 72px sans-serif';
    ctx.fillText('SENTRY PHOTO / GENERATIVE ART', 160, 480);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.font = '32px sans-serif';
    ctx.fillText('WebGL2 Passthrough Render Engine • 1920 × 1080', 160, 550);

    sampleCanvas.toBlob((blob) => {
      if (blob) {
        decodeAndUploadBlob(blob);
      }
    }, 'image/png');
  }, [decodeAndUploadBlob]);

  // Drag and drop support using unified Blob upload path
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

  // Initialize WebGL2 context, capability probe, listeners, and resources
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
      console.error('WebGL2 is not supported by your GPU or browser environment.');
      return;
    }

    glRef.current = gl;

    // Hardware capability probe on startup
    const caps = probeGpuCapabilities(gl);
    setGpuCaps(caps);

    // Helper to initialize or re-initialize WebGL2 pipelines
    const initPipelines = () => {
      try {
        quadRef.current = createFullscreenQuad(gl);
        rendererRef.current = createPassthroughRenderer(gl);
      } catch (err) {
        console.error('Failed to initialize WebGL2 pipeline:', err);
      }
    };

    initPipelines();

    // WebGL Context Loss & Restoration Handling
    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setIsContextLost(true);

      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      isDirtyRef.current = false;
      setRenderStatus('idle');

      quadRef.current = null;
      rendererRef.current = null;
      textureRef.current = null;

      console.warn('WebGL context lost! Rendering suspended until recovery.');
    };

    const handleContextRestored = () => {
      console.info('WebGL context restored! Recompiling shaders and reloading resources...');
      setIsContextLost(false);

      // Recompile shaders and restore geometry
      initPipelines();

      // Re-upload current image blob if available
      const blob = currentBlobRef.current;
      if (blob) {
        decodeAndUploadBlob(blob);
      } else {
        markDirty();
      }
    };

    canvas.addEventListener('webglcontextlost', handleContextLost, false);
    canvas.addEventListener('webglcontextrestored', handleContextRestored, false);

    // Initial render
    markDirty();

    // ResizeObserver for dirty-flag on-demand rendering on canvas resize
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

    // Explicit GPU Resource Cleanup on unmount
    return () => {
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
      }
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
      if (quadRef.current) {
        quadRef.current.destroy();
        quadRef.current = null;
      }
      if (rendererRef.current) {
        rendererRef.current.destroy();
        rendererRef.current = null;
      }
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

      {/* Non-blocking notice if image was downscaled to fit GPU limit */}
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

      {/* Non-blocking error if RGBA16F FBO probe failed */}
      {gpuCaps && !gpuCaps.isRgba16fFboSupported && (
        <div className="fbo-warning-badge" role="alert">
          <AlertTriangle size={14} />
          <span>Warning: RGBA16F FBO not complete ({gpuCaps.fboStatusText})</span>
        </div>
      )}

      {/* Precise on-demand telemetry overlay in top-right corner: render duration + idle state */}
      <div className="telemetry-badge">
        <div className="telemetry-item">
          <span className="telemetry-label">Render</span>
          <span className="telemetry-value accent">{lastFrameTimeMs}ms</span>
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
            <span className="telemetry-label">Res</span>
            <span className="telemetry-value" style={{ color: 'var(--text-secondary)' }}>
              {renderResolution.width}×{renderResolution.height}
            </span>
          </div>
        )}
      </div>

      {/* Empty State when no image has been loaded */}
      {!hasImage && (
        <div className="canvas-empty-state">
          <div className="empty-icon-wrap">
            <UploadCloud size={28} />
          </div>
          <h2 className="canvas-empty-title">Ready for Image Processing</h2>
          <p className="canvas-empty-desc">
            Pick a photo from disk via native dialog, or load the demo
            sample to inspect the WebGL2 passthrough pipeline.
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
};
