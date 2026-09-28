/**
 * WebGL2 Hardware Capability Probe
 *
 * Checks floating point renderability, texture limits, and RGBA16F FBO completeness.
 */

export interface GpuCaps {
  maxTextureSize: number;
  maxRenderbufferSize: number;
  hasColorBufferFloat: boolean;
  hasTextureFloatLinear: boolean;
  isRgba16fFboSupported: boolean;
  fboStatusText: string;
  renderer: string;
  vendor: string;
  glVersion: string;
}

let cachedCaps: GpuCaps | null = null;

export function probeGpuCapabilities(gl: WebGL2RenderingContext): GpuCaps {
  if (cachedCaps) {
    return cachedCaps;
  }

  const maxTextureSize = (gl.getParameter(gl.MAX_TEXTURE_SIZE) as number) || 4096;
  const maxRenderbufferSize = (gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) as number) || 4096;

  // Extensions required for HDR/RGBA16F rendering
  const extColorBufferFloat = gl.getExtension('EXT_color_buffer_float');
  const hasColorBufferFloat = extColorBufferFloat !== null;

  const extTextureFloatLinear = gl.getExtension('OES_texture_float_linear');
  const hasTextureFloatLinear = extTextureFloatLinear !== null;

  // Renderer info (if available via unmasked or standard parameters)
  let renderer = 'Unknown GPU';
  let vendor = 'Unknown Vendor';
  const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
  if (debugInfo) {
    renderer = (gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) as string) || renderer;
    vendor = (gl.getParameter(debugInfo.UNMASKED_VENDOR_WEBGL) as string) || vendor;
  } else {
    renderer = (gl.getParameter(gl.RENDERER) as string) || renderer;
    vendor = (gl.getParameter(gl.VENDOR) as string) || vendor;
  }
  const glVersion = (gl.getParameter(gl.VERSION) as string) || 'WebGL 2.0';

  // Probe RGBA16F Framebuffer completeness
  let isRgba16fFboSupported = false;
  let fboStatusText = 'OK';

  const testTex = gl.createTexture();
  const testFbo = gl.createFramebuffer();

  if (testTex && testFbo) {
    gl.bindTexture(gl.TEXTURE_2D, testTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    try {
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA16F,
        16,
        16,
        0,
        gl.RGBA,
        gl.HALF_FLOAT,
        null
      );

      gl.bindFramebuffer(gl.FRAMEBUFFER, testFbo);
      gl.framebufferTexture2D(
        gl.FRAMEBUFFER,
        gl.COLOR_ATTACHMENT0,
        gl.TEXTURE_2D,
        testTex,
        0
      );

      const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
      if (status === gl.FRAMEBUFFER_COMPLETE) {
        isRgba16fFboSupported = true;
        fboStatusText = 'FRAMEBUFFER_COMPLETE';
      } else {
        isRgba16fFboSupported = false;
        fboStatusText = `Incomplete status: 0x${status.toString(16)}`;
      }
    } catch (err) {
      isRgba16fFboSupported = false;
      fboStatusText = `Exception during FBO probe: ${String(err)}`;
    } finally {
      // Explicit cleanup of test probe GPU resources
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.deleteFramebuffer(testFbo);
      gl.deleteTexture(testTex);
    }
  } else {
    if (testTex) gl.deleteTexture(testTex);
    if (testFbo) gl.deleteFramebuffer(testFbo);
    fboStatusText = 'Failed to allocate probe resources';
  }

  cachedCaps = {
    maxTextureSize,
    maxRenderbufferSize,
    hasColorBufferFloat,
    hasTextureFloatLinear,
    isRgba16fFboSupported,
    fboStatusText,
    renderer,
    vendor,
    glVersion,
  };

  // Log once to console on startup
  console.info(
    `%c[Sentry GPU Caps]%c ${vendor} | ${renderer} | Version: ${glVersion}\n` +
      `  • MAX_TEXTURE_SIZE: ${maxTextureSize}\n` +
      `  • MAX_RENDERBUFFER_SIZE: ${maxRenderbufferSize}\n` +
      `  • EXT_color_buffer_float: ${hasColorBufferFloat}\n` +
      `  • OES_texture_float_linear: ${hasTextureFloatLinear}\n` +
      `  • RGBA16F FBO Completeness: ${isRgba16fFboSupported ? 'PASSED' : 'FAILED (' + fboStatusText + ')'}`,
    'color: #ff8a4c; font-weight: bold;',
    'color: inherit;'
  );

  return cachedCaps;
}
