import React, { useRef, useEffect, useState, useCallback, useImperativeHandle, forwardRef } from 'react';
import './Canvas.css';
import {
  TextureInfo,
  createTextureFromSource,
  probeGpuCapabilities,
  drawFullscreenQuad,
  GpuCaps,
} from '../gl';
import { runGpuSelfTest } from '../gl/selfTest';
import { compositor, CompositorDiagnostics } from '../layers/compositor';
import { useLayerStore, layerStore, useEditingMaskLayerId, useMaskBrushSettings } from '../layers/store';
import { LineSegment, isLiveLayer } from '../layers/types';
import { fontAtlasManager } from '../effects/text/atlas';
import { textSubsystem } from '../effects/text/textSubsystem';
import { imageToScreenCoords, screenToImageCoords, calculateAspectFit } from '../layers/coordinates';
import { paintStrokeSegment } from '../layers/mask';
import { LineHandleDragController } from './lineHandleDrag';
import { TransformOverlay } from './TransformOverlay';
import {
  shortcutManager,
  useShortcuts,
  formatBinding,
  LAYER_VISIBILITY_SHORTCUT_IDS,
} from './shortcutManager';
import { saveSnapSettings, loadSnapSettings } from '../layers/transformSnap';
import { HALATION_PRESETS } from '../presets';
import sampleImageUrl from '../../test-assets/real_portrait_photo.jpg';
import {
  Image as ImageIcon,
  UploadCloud,
  Sparkles,
  AlertTriangle,
  Info,
} from 'lucide-react';

export interface CanvasHandle {
  getGlContext: () => WebGL2RenderingContext | null;
  zoomIn: () => void;
  zoomOut: () => void;
  zoomFit: () => void;
  getZoom: () => number;
  isFit: () => boolean;
  openImageLayerDialog: () => void;
  toggleTransform: () => void;
  toggleTransformSnap: () => void;
}

interface CanvasProps {
  onImageDimensionsChange?: (dim: { width: number; height: number } | undefined) => void;
  onZoomChange?: (zoomPercent: number, isFit: boolean) => void;
  openFileDialogTrigger: number;
  openImageLayerTrigger?: number;
}

export const Canvas = forwardRef<CanvasHandle, CanvasProps>(function Canvas(
  { onImageDimensionsChange, onZoomChange, openFileDialogTrigger, openImageLayerTrigger },
  ref
) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const imageLayerFileInputRef = useRef<HTMLInputElement>(null);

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
    renderedLayerIds: [],
    skippedLayerIds: [],
    timingMethod: 'gl.finish + 1px readPixels',
  });
  const [hasImage, setHasImage] = useState<boolean>(false);
  const [imageDimensions, setImageDimensions] = useState<{ width: number; height: number } | null>(null);
  const [containerDimensions, setContainerDimensions] = useState<{ width: number; height: number }>({ width: 0, height: 0 });
  const [isContextLost, setIsContextLost] = useState<boolean>(false);
  const [gpuCaps, setGpuCaps] = useState<GpuCaps | null>(null);
  const [downscaleNotice, setDownscaleNotice] = useState<string | null>(null);

  const dragControllerRef = useRef<LineHandleDragController>(new LineHandleDragController());
  const stack = useLayerStore();

  // Read live shortcut for open_image (Item C)
  const shortcuts = useShortcuts();
  const openBinding = shortcuts.find((s) => s.id === 'open_image')?.binding;
  const openShortcutDisplay = formatBinding(openBinding);

  // hasActiveImage is true if base texture is loaded OR if an image layer exists in the stack
  const hasActiveImage = hasImage || stack.layers.some((l) => l.type === 'image_layer');

  // Reset base texture and image state when project is cleared to default initial stack
  useEffect(() => {
    const isCleanInitialStack =
      stack.layers.length === 1 &&
      stack.layers[0].type === 'image' &&
      stack.layers[0].name === 'Background' &&
      !(stack.layers[0] as any).imageAssetId;
    if (isCleanInitialStack && hasImage) {
      setHasImage(false);
      setImageDimensions(null);
      if (textureRef.current) {
        textureRef.current.destroy();
        textureRef.current = null;
      }
    }
  }, [stack.layers, hasImage]);

  // Transform Layer & Drag Over State
  const [isTransformActive, setIsTransformActive] = useState<boolean>(true);
  const [isDragOver, setIsDragOver] = useState<boolean>(false);

  // Canvas Zoom & Pan State (Priority 2 Item 10 & Phase 4 Item 3)
  const [zoom, setZoom] = useState<number>(1.0);
  const [isFit, setIsFit] = useState<boolean>(true);
  const zoomRef = useRef<number>(1.0);
  const isFitRef = useRef<boolean>(true);

  // Canvas Pan State
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const panRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const applyZoom = useCallback(
    (newZoom: number, newIsFit: boolean) => {
      zoomRef.current = newZoom;
      isFitRef.current = newIsFit;
      setZoom(newZoom);
      setIsFit(newIsFit);
      onZoomChange?.(Math.round(newZoom * 100), newIsFit);
      markDirty();
    },
    [onZoomChange]
  );

  const zoomIn = useCallback(() => {
    const current = isFitRef.current ? 1.0 : zoomRef.current;
    const next = Math.min(8.0, parseFloat((current * 1.25).toFixed(2)));
    applyZoom(next, false);
  }, [applyZoom]);

  const zoomOut = useCallback(() => {
    const current = isFitRef.current ? 1.0 : zoomRef.current;
    const next = Math.max(0.125, parseFloat((current / 1.25).toFixed(2)));
    applyZoom(next, false);
  }, [applyZoom]);

  const zoomFit = useCallback(() => {
    panRef.current = { x: 0, y: 0 };
    setPan({ x: 0, y: 0 });
    applyZoom(1.0, true);
  }, [applyZoom]);

  const toggleTransform = useCallback(() => {
    const curActive = layerStore.getState().layers.find((l) => l.id === layerStore.getState().activeLayerId);
    if (curActive?.type === 'image_layer') {
      setIsTransformActive((prev) => !prev);
    }
  }, []);

  const toggleTransformSnap = useCallback(() => {
    const curActive = layerStore.getState().layers.find((l) => l.id === layerStore.getState().activeLayerId);
    if (curActive?.type === 'image_layer') {
      const { enabled, config } = loadSnapSettings();
      saveSnapSettings(!enabled, config);
    }
  }, []);

  const handleOpenImageLayerDialogRef = useRef<() => void>(() => {});

  // Expose WebGL context & zoom controls via ref
  useImperativeHandle(ref, () => ({
    getGlContext: () => glRef.current,
    zoomIn,
    zoomOut,
    zoomFit,
    getZoom: () => zoomRef.current,
    isFit: () => isFitRef.current,
    getPan: () => panRef.current,
    openImageLayerDialog: () => handleOpenImageLayerDialogRef.current(),
    toggleTransform,
    toggleTransformSnap,
  }));

  // Track file open triggers from topbar
  useEffect(() => {
    if (openFileDialogTrigger > 0) {
      handleOpenDialog();
    }
  }, [openFileDialogTrigger]);

  useEffect(() => {
    if (openImageLayerTrigger && openImageLayerTrigger > 0) {
      handleOpenImageLayerDialogRef.current();
    }
  }, [openImageLayerTrigger]);

  /**
   * On-Demand Render Execution
   * Driven exclusively by markDirty()
   */
  const executeRender = useCallback(() => {
    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
    isDirtyRef.current = false;

    const gl = glRef.current;
    const canvas = canvasRef.current;
    if (!gl || !canvas || gl.isContextLost()) {
      setRenderStatus('idle');
      return;
    }

    if (canvas.clientWidth <= 0 || canvas.clientHeight <= 0) {
      // Re-schedule render if canvas layout has not completed reflow yet
      rafIdRef.current = requestAnimationFrame(executeRender);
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

    // Compute physical pan offset in canvas pixels
    const physicalPan = {
      x: panRef.current.x * dpr,
      y: panRef.current.y * dpr,
    };

    // Execute multi-pass layer composition with zoom factor and pan offset
    const stack = layerStore.getState();
    const effectiveZoom = isFitRef.current ? 1.0 : zoomRef.current;
    compositor.render(stack, canvas.width, canvas.height, effectiveZoom, physicalPan);

    setDiagnostics(compositor.diagnostics);
    setRenderStatus('idle');

    // Live Layer Continuous Animation Loop:
    // If any active, visible layer is a live animated layer (Matrix Rain / Typewriter), keep ticking!
    // When no live layers are visible, idle zero GL calls is strictly maintained.
    const hasLive = stack.layers.some((l) => isLiveLayer(l));
    if (hasLive && !(window as unknown as { __PAUSE_CANVAS_RAF__?: boolean }).__PAUSE_CANVAS_RAF__) {
      isDirtyRef.current = true;
      rafIdRef.current = requestAnimationFrame(executeRender);
    }
  }, []);

  /**
   * Schedules exactly one render frame on the next animation tick.
   */
  const markDirty = useCallback(() => {
    if ((window as unknown as { __PAUSE_CANVAS_RAF__?: boolean }).__PAUSE_CANVAS_RAF__) return;
    if (isDirtyRef.current) return;
    isDirtyRef.current = true;

    if (rafIdRef.current === null) {
      rafIdRef.current = requestAnimationFrame(executeRender);
    }
  }, [executeRender]);

/**
 * Unified Image Ingestion Pipeline
 * Decodes blob with EXIF-aware imageOrientation: 'from-image' and strict color preservation.
 * Rasterizes vector SVGs at high-DPI resolution (up to 2048px or canvas max dimension).
 * Uploads as SRGB8_ALPHA8 texture into LayerCompositor.
 */
async function loadBitmapFromBlob(
  blob: Blob,
  targetMaxDim: number = 2048
): Promise<ImageBitmap> {
  const isSvg =
    blob.type === 'image/svg+xml' ||
    (blob instanceof File && blob.name.toLowerCase().endsWith('.svg'));
  if (isSvg && typeof window !== 'undefined') {
    const url = URL.createObjectURL(blob);
    try {
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Failed to load SVG into Image element'));
        img.src = url;
      });

      const naturalW = img.naturalWidth || 300;
      const naturalH = img.naturalHeight || 150;
      const aspect = naturalW / naturalH;

      let rasterW = naturalW;
      let rasterH = naturalH;
      // High-DPI rasterization: if natural SVG dimensions are smaller than targetMaxDim,
      // scale up vector rendering so icon-sized SVGs render razor-sharp rather than blurry
      const maxDim = Math.max(targetMaxDim, 2048);
      if (Math.max(rasterW, rasterH) < maxDim) {
        if (naturalW >= naturalH) {
          rasterW = maxDim;
          rasterH = Math.max(1, Math.round(maxDim / aspect));
        } else {
          rasterH = maxDim;
          rasterW = Math.max(1, Math.round(maxDim * aspect));
        }
      }

      let canvas: OffscreenCanvas | HTMLCanvasElement;
      let ctx: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D | null;
      if (typeof OffscreenCanvas !== 'undefined') {
        canvas = new OffscreenCanvas(rasterW, rasterH);
        ctx = canvas.getContext('2d');
      } else {
        canvas = document.createElement('canvas');
        canvas.width = rasterW;
        canvas.height = rasterH;
        ctx = canvas.getContext('2d');
      }

      if (ctx) {
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, rasterW, rasterH);
        return await createImageBitmap(canvas, {
          imageOrientation: 'from-image',
          colorSpaceConversion: 'none',
          premultiplyAlpha: 'none',
        });
      }
    } catch (e) {
      console.warn('SVG high-DPI vector rasterization fallback:', e);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  return await createImageBitmap(blob, {
    imageOrientation: 'from-image',
    colorSpaceConversion: 'none',
    premultiplyAlpha: 'none',
  });
}

  const decodeAndUploadBlob = useCallback(
    async (blob: Blob, fileName?: string) => {
      const gl = glRef.current;
      if (!gl || gl.isContextLost()) return;

      currentBlobRef.current = blob;
      const maxTexSize = (gl.getParameter(gl.MAX_TEXTURE_SIZE) as number) || 4096;

      try {
        // EXIF-aware orientation decoding with no color alterations (high-DPI vector for SVG)
        let bitmap = await loadBitmapFromBlob(blob, maxTexSize);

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
        setImageDimensions({ width, height });

        compositor.setBaseTexture(tex.texture, width, height);

        if (fileName) {
          layerStore.setBackgroundName(fileName);
        }

        // Opening a base image clears unsaved changes
        layerStore.clearUnsavedChanges();

        if (onImageDimensionsChange) {
          onImageDimensionsChange({ width, height });
        }

        bitmap.close();
        // Execute immediate synchronous render so texture is drawn to canvas right away
        executeRender();
        // Also schedule follow-up animation frames to guarantee presentation after React commits DOM changes
        requestAnimationFrame(() => {
          executeRender();
          requestAnimationFrame(() => {
            executeRender();
          });
        });
      } catch (err) {
        console.error('Failed to decode and upload image:', err);
      }
    },
    [executeRender, onImageDimensionsChange]
  );

  // Automatically trigger render whenever hasImage or image dimensions change
  useEffect(() => {
    if (hasImage) {
      executeRender();
      const id1 = requestAnimationFrame(() => {
        executeRender();
        const id2 = requestAnimationFrame(() => {
          executeRender();
        });
        return () => cancelAnimationFrame(id2);
      });
      return () => cancelAnimationFrame(id1);
    }
  }, [hasImage, imageDimensions, executeRender]);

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
            const fileName = filePath.split(/[/\\]/).pop() || 'Background';
            const u8 = new Uint8Array(bytes);
            const blob = new Blob([u8]);
            await decodeAndUploadBlob(blob, fileName);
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
    await decodeAndUploadBlob(file, file.name);
    e.target.value = '';
  };

  const handleLoadSample = useCallback(async () => {
    try {
      const resp = await fetch(sampleImageUrl);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const blob = await resp.blob();
      await decodeAndUploadBlob(blob, 'real_portrait_photo.jpg');
    } catch {
      // Fallback: draw procedural test gradient canvas if asset fetch is unavailable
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
          decodeAndUploadBlob(blob, 'sample_generative.png');
        }
      }, 'image/png');
    }
  }, [decodeAndUploadBlob]);

  const addImageFileAsLayer = useCallback(
    async (file: File) => {
      const gl = glRef.current;
      if (!gl || gl.isContextLost()) return;

      try {
        const targetW = imageDimensions?.width || 1920;
        const targetH = imageDimensions?.height || 1080;
        const maxDim = Math.max(targetW, targetH, 2048);

        const bitmap = await loadBitmapFromBlob(file, maxDim);

        let initScale = 1.0;
        if (bitmap.width > targetW || bitmap.height > targetH) {
          initScale = parseFloat(Math.min(targetW / bitmap.width, targetH / bitmap.height).toFixed(3));
        }

        const tex = createTextureFromSource(gl, bitmap, {
          internalFormat: gl.SRGB8_ALPHA8,
          generateMipmaps: true,
          filter: 'linear',
        });

        const layerName = file.name.replace(/\.[^/.]+$/, '');
        const newLayer = layerStore.addImageLayer({
          name: layerName,
          imageAssetId: file.name,
          scale: initScale,
          fit: 'none',
          maintainAspectRatio: true,
        });

        compositor.setImageLayerTexture(newLayer.id, tex.texture, bitmap.width, bitmap.height, file);
        layerStore.selectLayer(newLayer.id, 'single');
        setIsTransformActive(true);

        bitmap.close();
        markDirty();
      } catch (err) {
        console.error('Failed to add image layer from dropped file:', err);
      }
    },
    [imageDimensions, markDirty]
  );

  const handleOpenImageLayerDialog = useCallback(async () => {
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
              extensions: ['png', 'jpg', 'jpeg', 'webp', 'avif', 'bmp', 'svg'],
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
            const fileName = filePath.split(/[/\\]/).pop() || 'image.png';
            const ext = fileName.split('.').pop()?.toLowerCase() || 'png';
            const mime = ext === 'jpg' ? 'image/jpeg' : `image/${ext}`;
            const file = new File([new Uint8Array(bytes)], fileName, { type: mime });
            await addImageFileAsLayer(file);
            return;
          }
        }
      } else {
        imageLayerFileInputRef.current?.click();
      }
    } catch (err) {
      console.warn('Tauri open image layer dialog fallback:', err);
      imageLayerFileInputRef.current?.click();
    }
  }, [addImageFileAsLayer]);

  handleOpenImageLayerDialogRef.current = handleOpenImageLayerDialog;

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isDragOver) setIsDragOver(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      const isImg =
        (file.type && file.type.startsWith('image/')) ||
        /\.(png|jpe?g|webp|avif|gif|svg|bmp|tiff?)$/i.test(file.name);
      if (isImg) {
        if (!hasImage) {
          await decodeAndUploadBlob(file, file.name);
        } else {
          await addImageFileAsLayer(file);
        }
      }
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
      preserveDrawingBuffer: true,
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

    let unlistenTauriDragDrop: (() => void) | null = null;
    if (typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window) {
      (async () => {
        try {
          const { invoke } = await import('@tauri-apps/api/core');
          const selfTest = await runGpuSelfTest(gl);
          const timingDiag = compositor.diagnostics;
          await invoke('log_telemetry', {
            payload: JSON.stringify({
              caps,
              selfTest,
              timingDiag,
              userAgent: navigator.userAgent,
            }, null, 2),
          });
        } catch (e) {
          console.error('Failed to log Tauri telemetry:', e);
        }

        try {
          const { getCurrentWebview } = await import('@tauri-apps/api/webview');
          const { invoke } = await import('@tauri-apps/api/core');
          const unlisten = await getCurrentWebview().onDragDropEvent(async (event) => {
            if (event.payload.type === 'drop') {
              const paths = event.payload.paths;
              for (const filePath of paths) {
                const isImg = /\.(png|jpe?g|webp|avif|gif|svg|bmp|tiff?)$/i.test(filePath);
                if (isImg) {
                  try {
                    const bytes = await invoke<number[]>('read_image_bytes', { path: filePath });
                    const fileName = filePath.split(/[/\\]/).pop() || 'image.png';
                    const ext = fileName.split('.').pop()?.toLowerCase() || 'png';
                    const mime = ext === 'jpg' ? 'image/jpeg' : `image/${ext}`;
                    const file = new File([new Uint8Array(bytes)], fileName, { type: mime });
                    if (!hasImageRef.current) {
                      await decodeAndUploadBlob(file, fileName);
                    } else {
                      await addImageFileAsLayer(file);
                    }
                  } catch (err) {
                    console.error('Failed to load dropped file from Tauri:', err);
                  }
                }
              }
            }
          });
          unlistenTauriDragDrop = unlisten;
        } catch (e) {
          console.warn('Tauri onDragDropEvent listener registration failed:', e);
        }
      })();
    }

    if (import.meta.env.DEV) {
      (window as unknown as Record<string, unknown>).__SENTRY_DEV__ = {
        gl,
        compositor,
        layerStore,
        probeGpuCapabilities: () => probeGpuCapabilities(gl),
        runGpuSelfTest: () => runGpuSelfTest(gl),
        loadSample: handleLoadSample,
        presets: HALATION_PRESETS,
        decodeAndUploadBlob,
        createTextureFromSource,
        drawFullscreenQuad,
        fontAtlasManager,
        textSubsystem,
        zoomFit,
        zoomIn,
        applyZoom: (z: number, fit: boolean = false) => applyZoom(z, fit),
        setPan: (x: number, y: number) => {
          panRef.current = { x, y };
          setPan({ x, y });
          markDirty();
        },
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
      compositor.handleContextLost();

      console.warn('WebGL context lost! Rendering suspended until recovery.');
    };

    const handleContextRestored = async () => {
      console.info('WebGL context restored! Rebuilding GPU pipelines and textures...');
      setIsContextLost(false);

      if (gl) {
        compositor.initialize(gl);
        await compositor.restoreImageLayerTextures(gl);
      }

      const blob = currentBlobRef.current;
      if (blob) {
        await decodeAndUploadBlob(blob);
      } else {
        executeRender();
      }
    };

    canvas.addEventListener('webglcontextlost', handleContextLost, false);
    canvas.addEventListener('webglcontextrestored', handleContextRestored, false);

    // Initial render trigger
    markDirty();

    // Measure initial container bounds
    if (containerRef.current) {
      setContainerDimensions({
        width: containerRef.current.clientWidth,
        height: containerRef.current.clientHeight,
      });
    }

    // ResizeObserver for canvas resize
    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && containerRef.current) {
      resizeObserver = new ResizeObserver((entries) => {
        for (const entry of entries) {
          setContainerDimensions({
            width: entry.contentRect.width,
            height: entry.contentRect.height,
          });
        }
        executeRender();
      });
      resizeObserver.observe(containerRef.current);
      if (canvasRef.current) {
        resizeObserver.observe(canvasRef.current);
      }
    }

    const handleWindowResize = () => {
      if (containerRef.current) {
        setContainerDimensions({
          width: containerRef.current.clientWidth,
          height: containerRef.current.clientHeight,
        });
      }
      executeRender();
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

      if (unlistenTauriDragDrop) unlistenTauriDragDrop();

      if (textureRef.current) {
        textureRef.current.destroy();
        textureRef.current = null;
      }
      compositor.dispose();
    };
  }, [decodeAndUploadBlob, executeRender, markDirty]);

  // Interactive On-Canvas Handles for 'line' parameters
  const activeLayer = stack.layers.find((l) => l.id === stack.activeLayerId);
  const lineParam: LineSegment | null =
    activeLayer?.params &&
    'line' in activeLayer.params &&
    typeof (activeLayer.params as any).line === 'object'
      ? (activeLayer.params as { line: LineSegment }).line
      : null;

  const effectiveZoom = isFit ? 1.0 : zoom;

  const editingMaskLayerId = useEditingMaskLayerId();
  const maskBrushSettings = useMaskBrushSettings();
  const isEditingMask = Boolean(
    editingMaskLayerId && activeLayer && editingMaskLayerId === activeLayer.id && activeLayer.mask
  );
  const isPaintingMaskRef = useRef<boolean>(false);
  const lastMaskPointRef = useRef<{ x: number; y: number } | null>(null);

  const isEditingMaskRef = useRef(isEditingMask);
  isEditingMaskRef.current = isEditingMask;
  const maskBrushSettingsRef = useRef(maskBrushSettings);
  maskBrushSettingsRef.current = maskBrushSettings;
  const hasImageRef = useRef(hasImage);
  hasImageRef.current = hasImage;

  // Auto-activate transform overlay whenever an image layer is active
  useEffect(() => {
    if (activeLayer?.type === 'image_layer') {
      setIsTransformActive(true);
    }
  }, [activeLayer?.id, activeLayer?.type]);
  const [brushCursor, setBrushCursor] = useState<{ x: number; y: number; visible: boolean }>({
    x: 0,
    y: 0,
    visible: false,
  });

  const isSpacePressedRef = useRef<boolean>(false);
  const isDraggingCanvasRef = useRef<boolean>(false);
  const dragStartPosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const dragStartPanRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  let maskScreenRadius = 20;
  if (imageDimensions && containerDimensions.width > 0 && containerDimensions.height > 0) {
    const bounds = {
      containerWidth: containerDimensions.width,
      containerHeight: containerDimensions.height,
      imageWidth: imageDimensions.width,
      imageHeight: imageDimensions.height,
      zoom: effectiveZoom,
      panX: pan.x,
      panY: pan.y,
    };
    const fitRect = calculateAspectFit(bounds);
    const scale = fitRect.width / imageDimensions.width;
    maskScreenRadius = Math.max(2, (maskBrushSettings.size / 2) * scale);
  }

  let p1Screen = { x: 0, y: 0 };
  let p2Screen = { x: 0, y: 0 };
  if (
    lineParam &&
    imageDimensions &&
    containerDimensions.width > 0 &&
    containerDimensions.height > 0
  ) {
    const bounds = {
      containerWidth: containerDimensions.width,
      containerHeight: containerDimensions.height,
      imageWidth: imageDimensions.width,
      imageHeight: imageDimensions.height,
      zoom: effectiveZoom,
      panX: pan.x,
      panY: pan.y,
    };
    p1Screen = imageToScreenCoords({ u: lineParam.x1, v: lineParam.y1 }, bounds);
    p2Screen = imageToScreenCoords({ u: lineParam.x2, v: lineParam.y2 }, bounds);
  }

  // Cmd/Ctrl + Wheel, Trackpad Panning & Zoom, and Keyboard Shortcuts
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    // Trackpad pinch-to-zoom, two-finger panning, and mouse wheel zoom
    const handleWheel = (e: WheelEvent) => {
      // Prevent unintended browser/page scrolling or bounce while interacting with the canvas
      e.preventDefault();

      if (e.ctrlKey || e.metaKey) {
        // Trackpad pinch-to-zoom emits wheel events with e.ctrlKey === true on macOS (WebKit/Chromium)
        // and Windows (WebView2/Chromium). Mouse wheel zoom uses Cmd+wheel (macOS) or Ctrl+wheel (Windows/Linux).
        const clampedDelta = Math.max(-100, Math.min(100, e.deltaY));
        const zoomDelta = Math.exp(-clampedDelta * 0.005);
        const current = isFitRef.current ? 1.0 : zoomRef.current;
        const next = Math.max(0.125, Math.min(8.0, parseFloat((current * zoomDelta).toFixed(3))));
        applyZoom(next, false);
      } else {
        // Two-finger trackpad panning or mouse wheel panning
        panRef.current.x -= e.deltaX;
        panRef.current.y -= e.deltaY;
        setPan({ x: panRef.current.x, y: panRef.current.y });
        markDirty();
      }
    };

    // Native WebKit gesture events for macOS WKWebView pinch gestures
    let gestureStartZoom = 1.0;
    const handleGestureStart = (e: Event) => {
      e.preventDefault();
      gestureStartZoom = isFitRef.current ? 1.0 : zoomRef.current;
    };
    const handleGestureChange = (e: any) => {
      e.preventDefault();
      if (typeof e.scale === 'number') {
        const next = Math.max(0.125, Math.min(8.0, parseFloat((gestureStartZoom * e.scale).toFixed(3))));
        applyZoom(next, false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (shortcutManager.matches(e, 'pan_canvas')) {
        isSpacePressedRef.current = true;
      }

      // Do not hijack shortcuts when user is typing in a text field
      const target = e.target;
      const isInputActive =
        target instanceof Element && (
          target instanceof HTMLInputElement ||
          target instanceof HTMLTextAreaElement ||
          (target as HTMLElement).isContentEditable ||
          target.getAttribute('role') === 'textbox' ||
          target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA'
        );
      if (isInputActive) return;

      // Import Image Layer Shortcut (Default: Cmd/Ctrl + Shift + O)
      if (shortcutManager.matches(e, 'import_image_layer')) {
        e.preventDefault();
        handleOpenImageLayerDialogRef.current();
        return;
      }

      // Transform Layer Shortcut (Default: Cmd/Ctrl + T)
      if (shortcutManager.matches(e, 'transform_layer')) {
        const curActive = layerStore.getState().layers.find((l) => l.id === layerStore.getState().activeLayerId);
        if (curActive?.type === 'image_layer') {
          e.preventDefault();
          toggleTransform();
          return;
        }
      }

      // Toggle Transform Snap Shortcut (Default: Cmd/Ctrl + Shift + T)
      if (shortcutManager.matches(e, 'toggle_transform_snap') && !isTransformActive) {
        const curActive = layerStore.getState().layers.find((l) => l.id === layerStore.getState().activeLayerId);
        if (curActive?.type === 'image_layer') {
          e.preventDefault();
          toggleTransformSnap();
          return;
        }
      }

      // Mask Invert Shortcut (Default: Cmd/Ctrl + I)
      if (shortcutManager.matches(e, 'invert_mask')) {
        const curActive = layerStore.getState().layers.find((l) => l.id === layerStore.getState().activeLayerId);
        if (curActive?.mask) {
          e.preventDefault();
          layerStore.toggleLayerMaskInverted(curActive.id);
          return;
        }
      }

      // Photoshop Mask Painting Shortcuts (X to swap, [ ] for size/hardness)
      if (isEditingMaskRef.current) {
        if (shortcutManager.matches(e, 'swap_brush_mode')) {
          e.preventDefault();
          layerStore.setBrushSettings({
            mode: maskBrushSettingsRef.current.mode === 'hide' ? 'reveal' : 'hide',
          });
          return;
        }
        if (shortcutManager.matches(e, 'decrease_brush_hardness')) {
          e.preventDefault();
          layerStore.setBrushSettings({
            hardness: Math.max(0, parseFloat((maskBrushSettingsRef.current.hardness - 0.1).toFixed(2))),
          });
          return;
        }
        if (shortcutManager.matches(e, 'decrease_brush_size')) {
          e.preventDefault();
          layerStore.setBrushSettings({
            size: Math.max(5, maskBrushSettingsRef.current.size - 10),
          });
          return;
        }
        if (shortcutManager.matches(e, 'increase_brush_hardness')) {
          e.preventDefault();
          layerStore.setBrushSettings({
            hardness: Math.min(1.0, parseFloat((maskBrushSettingsRef.current.hardness + 0.1).toFixed(2))),
          });
          return;
        }
        if (shortcutManager.matches(e, 'increase_brush_size')) {
          e.preventDefault();
          layerStore.setBrushSettings({
            size: Math.min(500, maskBrushSettingsRef.current.size + 10),
          });
          return;
        }
      }

      // Zoom Shortcuts
      if (shortcutManager.matches(e, 'zoom_in')) {
        e.preventDefault();
        zoomIn();
        return;
      } else if (shortcutManager.matches(e, 'zoom_out')) {
        e.preventDefault();
        zoomOut();
        return;
      } else if (shortcutManager.matches(e, 'zoom_fit')) {
        e.preventDefault();
        zoomFit();
        return;
      }

      // Cmd/Ctrl + 1..9: Toggle visibility of layers by position (Task 0c)
      // Display order is top-to-bottom: position 1 is the topmost layer
      for (let digit = 1; digit <= 9; digit++) {
        const shortcutId = LAYER_VISIBILITY_SHORTCUT_IDS[digit - 1];
        if (shortcutManager.matches(e, shortcutId)) {
          const layers = layerStore.getState().layers;
          const displayLayers = [...layers].reverse();
          const targetLayer = displayLayers[digit - 1];
          if (targetLayer) {
            e.preventDefault();
            layerStore.setVisible(targetLayer.id, !targetLayer.visible);
            return;
          }
        }
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (shortcutManager.matches(e, 'pan_canvas')) {
        isSpacePressedRef.current = false;
      }
    };

    container.addEventListener('wheel', handleWheel, { passive: false });
    container.addEventListener('gesturestart', handleGestureStart, { passive: false });
    container.addEventListener('gesturechange', handleGestureChange, { passive: false });
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);

    return () => {
      container.removeEventListener('wheel', handleWheel);
      container.removeEventListener('gesturestart', handleGestureStart);
      container.removeEventListener('gesturechange', handleGestureChange);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [applyZoom, zoomIn, zoomOut, zoomFit, markDirty]);

  const handleContainerPointerDown = (e: React.PointerEvent) => {
    if (e.button === 1 || isSpacePressedRef.current) {
      e.preventDefault();
      isDraggingCanvasRef.current = true;
      dragStartPosRef.current = { x: e.clientX, y: e.clientY };
      dragStartPanRef.current = { ...panRef.current };
      (e.currentTarget as Element).setPointerCapture(e.pointerId);
    }
  };

  const handleContainerPointerMove = (e: React.PointerEvent) => {
    if (isDraggingCanvasRef.current) {
      e.preventDefault();
      const dx = e.clientX - dragStartPosRef.current.x;
      const dy = e.clientY - dragStartPosRef.current.y;
      panRef.current = {
        x: dragStartPanRef.current.x + dx,
        y: dragStartPanRef.current.y + dy,
      };
      setPan({ x: panRef.current.x, y: panRef.current.y });
      markDirty();
    }
  };

  const handleContainerPointerUp = (e: React.PointerEvent) => {
    if (isDraggingCanvasRef.current) {
      isDraggingCanvasRef.current = false;
      try {
        (e.currentTarget as Element).releasePointerCapture(e.pointerId);
      } catch {}
    }
  };

  const handlePointerDown = (e: React.PointerEvent, handle: 'p1' | 'p2') => {
    e.stopPropagation();
    try {
      (e.currentTarget as Element).setPointerCapture(e.pointerId);
    } catch {}
    dragControllerRef.current.start(handle);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (
      !dragControllerRef.current.isDragging ||
      !activeLayer ||
      !lineParam ||
      !imageDimensions ||
      !containerRef.current
    )
      return;
    const rect = containerRef.current.getBoundingClientRect();
    const screenX = e.clientX - rect.left;
    const screenY = e.clientY - rect.top;
    const bounds = {
      containerWidth: containerDimensions.width,
      containerHeight: containerDimensions.height,
      imageWidth: imageDimensions.width,
      imageHeight: imageDimensions.height,
      zoom: effectiveZoom,
      panX: pan.x,
      panY: pan.y,
    };
    const normalized = screenToImageCoords({ x: screenX, y: screenY }, bounds, true);
    dragControllerRef.current.move(
      normalized.u,
      normalized.v,
      activeLayer.id,
      activeLayer.params,
      lineParam
    );
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    try {
      (e.currentTarget as Element).releasePointerCapture(e.pointerId);
    } catch {}
    dragControllerRef.current.onPointerUp();
  };

  const handlePointerCancel = (e: React.PointerEvent) => {
    try {
      (e.currentTarget as Element).releasePointerCapture(e.pointerId);
    } catch {}
    dragControllerRef.current.onPointerCancel();
  };

  const handleLostPointerCapture = () => {
    dragControllerRef.current.onLostPointerCapture();
  };

  const handleMaskPointerDown = (e: React.PointerEvent) => {
    if (!isEditingMask || !activeLayer?.mask || !imageDimensions || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const screenX = e.clientX - rect.left;
    const screenY = e.clientY - rect.top;
    const bounds = {
      containerWidth: containerDimensions.width,
      containerHeight: containerDimensions.height,
      imageWidth: imageDimensions.width,
      imageHeight: imageDimensions.height,
      zoom: effectiveZoom,
      panX: pan.x,
      panY: pan.y,
    };
    const { u, v } = screenToImageCoords({ x: screenX, y: screenY }, bounds, true);
    if (u < 0 || u > 1 || v < 0 || v > 1) return;

    try {
      (e.currentTarget as Element).setPointerCapture(e.pointerId);
    } catch {}

    layerStore.beginTransaction();
    isPaintingMaskRef.current = true;

    const mask = activeLayer.mask;
    const imgX = Math.round(u * mask.width);
    const imgY = Math.round((1.0 - v) * mask.height);
    lastMaskPointRef.current = { x: imgX, y: imgY };

    const isReveal = maskBrushSettings.mode === 'reveal' ? !e.altKey : e.altKey;
    paintStrokeSegment(
      mask,
      imgX,
      imgY,
      imgX,
      imgY,
      maskBrushSettings.size,
      maskBrushSettings.hardness,
      maskBrushSettings.flow,
      isReveal
    );
    layerStore.setLayerMask(activeLayer.id, { ...mask, data: new Uint8Array(mask.data) });
    markDirty();
  };

  const handleMaskPointerMove = (e: React.PointerEvent) => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const screenX = e.clientX - rect.left;
    const screenY = e.clientY - rect.top;

    if (isEditingMask) {
      setBrushCursor({ x: screenX, y: screenY, visible: true });
    }

    if (!isPaintingMaskRef.current || !activeLayer?.mask || !lastMaskPointRef.current || !imageDimensions) {
      return;
    }

    const bounds = {
      containerWidth: containerDimensions.width,
      containerHeight: containerDimensions.height,
      imageWidth: imageDimensions.width,
      imageHeight: imageDimensions.height,
      zoom: effectiveZoom,
      panX: pan.x,
      panY: pan.y,
    };
    const { u, v } = screenToImageCoords({ x: screenX, y: screenY }, bounds, true);
    const mask = activeLayer.mask;
    const currX = Math.round(u * mask.width);
    const currY = Math.round((1.0 - v) * mask.height);

    const isReveal = maskBrushSettings.mode === 'reveal' ? !e.altKey : e.altKey;
    paintStrokeSegment(
      mask,
      lastMaskPointRef.current.x,
      lastMaskPointRef.current.y,
      currX,
      currY,
      maskBrushSettings.size,
      maskBrushSettings.hardness,
      maskBrushSettings.flow,
      isReveal
    );
    lastMaskPointRef.current = { x: currX, y: currY };
    layerStore.setLayerMask(activeLayer.id, { ...mask, data: new Uint8Array(mask.data) });
    markDirty();
  };

  const handleMaskPointerEnd = (e?: React.PointerEvent) => {
    if (isPaintingMaskRef.current) {
      isPaintingMaskRef.current = false;
      lastMaskPointRef.current = null;
      if (e) {
        try {
          (e.currentTarget as Element).releasePointerCapture(e.pointerId);
        } catch {}
      }
      layerStore.commit();
      markDirty();
    }
  };

  useEffect(() => {
    const handleBlur = () => {
      dragControllerRef.current.onWindowBlur();
      if (isPaintingMaskRef.current) {
        isPaintingMaskRef.current = false;
        lastMaskPointRef.current = null;
        layerStore.commit();
        markDirty();
      }
    };
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('blur', handleBlur);
      dragControllerRef.current.onComponentUnmount();
    };
  }, []);

  return (
    <div
      ref={containerRef}
      className="canvas-area"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      onPointerDown={handleContainerPointerDown}
      onPointerMove={handleContainerPointerMove}
      onPointerUp={handleContainerPointerUp}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png, image/jpeg, image/webp, image/avif, image/gif, image/bmp, image/svg+xml"
        style={{ display: 'none' }}
        onChange={handleFileInputChange}
      />
      <input
        ref={imageLayerFileInputRef}
        type="file"
        accept="image/png, image/jpeg, image/webp, image/avif, image/gif, image/bmp, image/svg+xml"
        style={{ display: 'none' }}
        onChange={async (e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          await addImageFileAsLayer(file);
          e.target.value = '';
        }}
      />

      <canvas ref={canvasRef} className="gl-canvas" />

      {/* On-Canvas Drag Handles Overlay for 'line' parameters */}
      {hasImage && lineParam && imageDimensions && containerDimensions.width > 0 && (
        <svg
          className="canvas-line-handles-overlay"
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: '100%',
            height: '100%',
            pointerEvents: 'none',
            zIndex: 8,
          }}
        >
          <line
            x1={p1Screen.x}
            y1={p1Screen.y}
            x2={p2Screen.x}
            y2={p2Screen.y}
            stroke="var(--accent)"
            strokeWidth={2}
            strokeDasharray="4 4"
            opacity={0.85}
          />
          <circle
            className="line-handle-point line-handle-p1"
            cx={p1Screen.x}
            cy={p1Screen.y}
            r={8}
            fill="var(--accent)"
            stroke="#ffffff"
            strokeWidth={2}
            style={{ cursor: 'crosshair', pointerEvents: 'auto' }}
            onPointerDown={(e) => handlePointerDown(e, 'p1')}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerCancel}
            onLostPointerCapture={handleLostPointerCapture}
          />
          <circle
            className="line-handle-point line-handle-p2"
            cx={p2Screen.x}
            cy={p2Screen.y}
            r={8}
            fill="var(--accent)"
            stroke="#ffffff"
            strokeWidth={2}
            style={{ cursor: 'crosshair', pointerEvents: 'auto' }}
            onPointerDown={(e) => handlePointerDown(e, 'p2')}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerCancel}
            onLostPointerCapture={handleLostPointerCapture}
          />
        </svg>
      )}

      {/* On-Canvas Mask Painting & Brush Cursor Overlay */}
      {isEditingMask && hasImage && imageDimensions && containerDimensions.width > 0 && (
        <svg
          className="canvas-mask-overlay"
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: '100%',
            height: '100%',
            pointerEvents: lineParam ? 'none' : 'auto',
            cursor: 'none',
            zIndex: 7,
          }}
          onPointerDown={handleMaskPointerDown}
          onPointerMove={handleMaskPointerMove}
          onPointerUp={handleMaskPointerEnd}
          onPointerCancel={handleMaskPointerEnd}
          onLostPointerCapture={handleMaskPointerEnd}
          onPointerLeave={() => setBrushCursor((prev) => ({ ...prev, visible: false }))}
        >
          {brushCursor.visible && (
            <g transform={`translate(${brushCursor.x}, ${brushCursor.y})`}>
              <circle
                r={maskScreenRadius}
                fill="none"
                stroke="#ffffff"
                strokeWidth={1.5}
                strokeDasharray="3 3"
                opacity={0.9}
              />
              <circle
                r={maskScreenRadius}
                fill="none"
                stroke="#000000"
                strokeWidth={1}
                strokeDasharray="3 3"
                strokeDashoffset={3}
                opacity={0.6}
              />
              {maskBrushSettings.hardness < 0.98 && (
                <circle
                  r={maskScreenRadius * maskBrushSettings.hardness}
                  fill="none"
                  stroke="var(--accent)"
                  strokeWidth={1}
                  opacity={0.6}
                />
              )}
            </g>
          )}
        </svg>
      )}

      {/* Interactive Transform Overlay for Image Layers */}
      {hasImage &&
        activeLayer?.type === 'image_layer' &&
        isTransformActive &&
        !isEditingMask &&
        imageDimensions &&
        containerDimensions.width > 0 && (
          <TransformOverlay
            layer={activeLayer}
            bounds={{
              containerWidth: containerDimensions.width,
              containerHeight: containerDimensions.height,
              imageWidth: imageDimensions.width,
              imageHeight: imageDimensions.height,
              zoom: effectiveZoom,
              panX: pan.x,
              panY: pan.y,
            }}
            canvasWidth={imageDimensions.width}
            canvasHeight={imageDimensions.height}
            onCommit={() => setIsTransformActive(false)}
            onCancel={() => setIsTransformActive(false)}
          />
        )}

      {/* Mask Isolation Notice Banner */}
      {activeLayer?.mask?.isolated && (
        <div
          className="mask-isolate-banner"
          style={{
            position: 'absolute',
            top: 16,
            left: '50%',
            transform: 'translateX(-50%)',
            background: 'rgba(15, 23, 42, 0.95)',
            border: '1px solid var(--accent, #38bdf8)',
            borderRadius: '20px',
            padding: '6px 16px',
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
            fontSize: '12px',
            color: '#f8fafc',
            boxShadow: '0 4px 16px rgba(0, 0, 0, 0.5)',
            zIndex: 30,
          }}
        >
          <span>
            Viewing <b>Layer Mask (Grayscale Isolation)</b> — Alt/Option-click thumbnail to exit
          </span>
          <button
            type="button"
            className="secondary-btn"
            style={{ padding: '2px 8px', fontSize: '11px', height: '22px' }}
            onClick={() => layerStore.toggleLayerMaskIsolated(activeLayer.id)}
          >
            Exit Mask View
          </button>
        </div>
      )}

      {/* Drag & Drop Visual Target Overlay */}
      {isDragOver && (
        <div
          className="canvas-dropzone-active-overlay"
          style={{
            position: 'absolute',
            inset: 0,
            background: 'rgba(56, 189, 248, 0.12)',
            border: '2px dashed var(--accent, #38bdf8)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '12px',
            zIndex: 40,
            pointerEvents: 'none',
          }}
        >
          <UploadCloud size={48} style={{ color: 'var(--accent, #38bdf8)' }} />
          <div style={{ fontSize: '16px', fontWeight: 600, color: '#f8fafc' }}>
            {hasImage ? 'Drop Image to Add as Layer' : 'Drop Image to Open'}
          </div>
          <div style={{ fontSize: '12px', color: 'var(--text-secondary, #94a3b8)' }}>
            Intrinsic aspect ratio will be preserved without distortion
          </div>
        </div>
      )}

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
      {!hasActiveImage && (
        <div className="canvas-empty-state" data-testid="canvas-empty-state">
          <div className="empty-icon-wrap">
            <UploadCloud size={30} />
          </div>
          <h2 className="canvas-empty-title">Open an image to get started</h2>
          <p className="canvas-empty-desc">
            Drag and drop an image file here, or click below to browse disk.
          </p>
          <div className="empty-btn-group">
            <button
              className="primary-btn"
              onClick={handleOpenDialog}
              data-testid="canvas-empty-open-btn"
            >
              <ImageIcon size={15} />
              <span>Open Image</span>
              {openShortcutDisplay && (
                <span className="empty-shortcut-badge" data-testid="canvas-empty-shortcut-badge">
                  {openShortcutDisplay}
                </span>
              )}
            </button>
          </div>
          <button
            className="empty-sample-link"
            onClick={handleLoadSample}
            data-testid="canvas-empty-sample-link"
          >
            <Sparkles size={13} style={{ color: 'var(--accent)' }} />
            <span>Try a sample image</span>
          </button>
        </div>
      )}
    </div>
  );
});
