import React, { useRef, useEffect, useState, useCallback } from 'react';
import {
  createFullscreenQuad,
  QuadGeometry,
  createPassthroughRenderer,
  PassthroughRenderer,
  createTextureFromImage,
  TextureInfo,
} from '../gl';
import { Image as ImageIcon, UploadCloud, Sparkles, AlertTriangle, CheckCircle2 } from 'lucide-react';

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
  const currentImageRef = useRef<HTMLImageElement | null>(null);

  // Dirty-flag on-demand render controls
  const isDirtyRef = useRef<boolean>(false);
  const rafIdRef = useRef<number | null>(null);

  // Telemetry & state
  const [lastFrameTimeMs, setLastFrameTimeMs] = useState<number>(0);
  const [renderCount, setRenderCount] = useState<number>(0);
  const [hasImage, setHasImage] = useState<boolean>(false);
  const [isContextLost, setIsContextLost] = useState<boolean>(false);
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
      return;
    }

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
    const img = currentImageRef.current;

    if (texture && quad && renderer && img) {
      renderer.render(
        texture.texture,
        quad,
        canvas.width,
        canvas.height,
        img.naturalWidth || img.width,
        img.naturalHeight || img.height,
        'contain'
      );
    }

    const tEnd = performance.now();
    const frameDuration = parseFloat((tEnd - tStart).toFixed(2));
    setLastFrameTimeMs(frameDuration);
    setRenderCount((c) => c + 1);
  }, []);

  /**
   * Schedules exactly one render frame on the next animation tick.
   * If already dirty/scheduled, avoids redundant calls.
   */
  const markDirty = useCallback(() => {
    if (isDirtyRef.current) return;
    isDirtyRef.current = true;

    if (rafIdRef.current === null) {
      rafIdRef.current = requestAnimationFrame(executeRender);
    }
  }, [executeRender]);

  /**
   * Load an HTMLImageElement into WebGL2 texture with explicit GPU cleanup of old texture
   */
  const loadHTMLImage = useCallback(
    (img: HTMLImageElement) => {
      const gl = glRef.current;
      if (!gl || gl.isContextLost()) return;

      // Explicit GPU resource cleanup: delete old texture before creating new
      if (textureRef.current) {
        textureRef.current.destroy();
        textureRef.current = null;
      }

      try {
        const tex = createTextureFromImage(gl, img, { flipY: true, filter: 'linear' });
        textureRef.current = tex;
        currentImageRef.current = img;
        setHasImage(true);
        const width = img.naturalWidth || img.width;
        const height = img.naturalHeight || img.height;
        setRenderResolution({ width, height });

        if (onImageDimensionsChange) {
          onImageDimensionsChange({ width, height });
        }

        // Trigger on-demand render
        markDirty();
      } catch (err) {
        console.error('Failed to create WebGL texture from image:', err);
      }
    },
    [markDirty, onImageDimensionsChange]
  );

  // File open handling via Tauri Native Dialog with browser fallback
  const handleOpenDialog = useCallback(async () => {
    try {
      const isTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
      if (isTauri) {
        const { open } = await import('@tauri-apps/plugin-dialog');
        const { convertFileSrc } = await import('@tauri-apps/api/core');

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
            const assetUrl = convertFileSrc(filePath);
            const img = new Image();
            img.crossOrigin = 'anonymous';
            img.onload = () => loadHTMLImage(img);
            img.onerror = () => {
              console.error('Failed to load image from asset URL:', assetUrl);
              fileInputRef.current?.click();
            };
            img.src = assetUrl;
            return;
          }
        }
      } else {
        fileInputRef.current?.click();
      }
    } catch (err) {
      console.warn('Tauri dialog failed or not available, falling back to input:', err);
      fileInputRef.current?.click();
    }
  }, [loadHTMLImage]);

  // Handle standard HTML input change
  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const result = event.target?.result as string;
      if (result) {
        const img = new Image();
        img.onload = () => loadHTMLImage(img);
        img.src = result;
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  // Generate a procedural sample art image (for instant demonstration/testing)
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

    const img = new Image();
    img.onload = () => loadHTMLImage(img);
    img.src = sampleCanvas.toDataURL('image/png');
  }, [loadHTMLImage]);

  // Drag and drop support
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith('image/')) {
      const reader = new FileReader();
      reader.onload = (event) => {
        const result = event.target?.result as string;
        if (result) {
          const img = new Image();
          img.onload = () => loadHTMLImage(img);
          img.src = result;
        }
      };
      reader.readAsDataURL(file);
    }
  };

  // Initialize WebGL2 context, listeners, and resources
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

    // 2. WebGL Context Loss & Restoration Handling
    const handleContextLost = (e: Event) => {
      // Must prevent default to allow browser to restore WebGL context
      e.preventDefault();
      setIsContextLost(true);

      // Cancel any scheduled render
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      isDirtyRef.current = false;

      // Invalidate existing GPU handles without calling delete (since context is gone)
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

      // Re-upload current image texture if one was loaded
      const currentImg = currentImageRef.current;
      if (currentImg && gl) {
        try {
          const tex = createTextureFromImage(gl, currentImg, {
            flipY: true,
            filter: 'linear',
          });
          textureRef.current = tex;
        } catch (err) {
          console.error('Failed to restore image texture:', err);
        }
      }

      // Trigger re-render
      markDirty();
    };

    canvas.addEventListener('webglcontextlost', handleContextLost, false);
    canvas.addEventListener('webglcontextrestored', handleContextRestored, false);

    // Initial render
    markDirty();

    // 4. ResizeObserver for dirty-flag on-demand rendering on canvas resize
    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && containerRef.current) {
      resizeObserver = new ResizeObserver(() => {
        markDirty();
      });
      resizeObserver.observe(containerRef.current);
    }

    // Window resize fallback
    const handleWindowResize = () => {
      markDirty();
    };
    window.addEventListener('resize', handleWindowResize);

    // 3. Explicit GPU Resource Cleanup on unmount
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
  }, [markDirty]);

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
          <AlertTriangle size={14} className="context-lost-icon" />
          <span>GPU context lost, recovering...</span>
        </div>
      )}

      {/* Resource-efficient on-demand telemetry overlay in top-right corner */}
      <div className="telemetry-badge">
        <div className="telemetry-item">
          <span className="telemetry-label">Mode</span>
          <span className="telemetry-value">Demand</span>
        </div>
        <div className="telemetry-item">
          <span className="telemetry-label">Passes</span>
          <span className="telemetry-value">{renderCount}</span>
        </div>
        <div className="telemetry-item">
          <span className="telemetry-label">Frame</span>
          <span className="telemetry-value accent">{lastFrameTimeMs}ms</span>
        </div>
        <div className="telemetry-item">
          <span className="telemetry-label">GPU</span>
          <span className="telemetry-value" style={{ color: '#10b981' }}>
            <CheckCircle2 size={10} style={{ display: 'inline', marginRight: 2 }} />
            Idle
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
            Pick a photo from your disk via the native dialog, or load the demo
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
