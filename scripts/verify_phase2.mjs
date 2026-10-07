import { spawn } from 'child_process';
import os from 'os';
import fs from 'fs';
import path from 'path';

function getBrowserExecutable() {
  if (process.env.BROWSER_PATH && fs.existsSync(process.env.BROWSER_PATH)) {
    return process.env.BROWSER_PATH;
  }
  if (process.env.CHROME_BIN && fs.existsSync(process.env.CHROME_BIN)) {
    return process.env.CHROME_BIN;
  }

  const platform = os.platform();
  const candidates = [];

  if (platform === 'darwin') {
    candidates.push(
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
      '/Applications/Opera.app/Contents/MacOS/Opera',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
      '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser'
    );
  } else if (platform === 'linux') {
    candidates.push(
      '/usr/bin/google-chrome',
      '/usr/bin/google-chrome-stable',
      '/usr/bin/chromium',
      '/usr/bin/chromium-browser'
    );
  } else if (platform === 'win32') {
    const progFiles = process.env['ProgramFiles'] || 'C:\\Program Files';
    const progFilesX86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
    candidates.push(
      path.join(progFiles, 'Google\\Chrome\\Application\\chrome.exe'),
      path.join(progFilesX86, 'Google\\Chrome\\Application\\chrome.exe'),
      path.join(progFiles, 'Microsoft\\Edge\\Application\\msedge.exe')
    );
  }

  for (const c of candidates) {
    if (fs.existsSync(c)) {
      return c;
    }
  }
  throw new Error('No compatible Chromium browser found. Set BROWSER_PATH environment variable.');
}

const DEBUG_PORT = 9222;

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function getWsUrl() {
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`);
      if (res.ok) {
        const list = await res.json();
        const appPage = list.find((p) => p.url && p.url.includes('1420'));
        if (appPage && appPage.webSocketDebuggerUrl) {
          return appPage.webSocketDebuggerUrl;
        }
        const regularPage = list.find((p) => p.type === 'page' && !p.url.includes('extension') && !p.url.includes('opera:'));
        if (regularPage && regularPage.webSocketDebuggerUrl) {
          return regularPage.webSocketDebuggerUrl;
        }
        // If no regular page, try creating one
        if (i > 5) {
          const newRes = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/new?http://localhost:1420/`, { method: 'PUT' }).catch(() => null);
          if (newRes && newRes.ok) {
            const newPage = await newRes.json();
            if (newPage.webSocketDebuggerUrl) return newPage.webSocketDebuggerUrl;
          }
        }
      }
    } catch (e) {
      // waiting
    }
    await delay(300);
  }
  throw new Error('Could not find remote debugging websocket url');
}

class CdpClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.ws = null;
    this.id = 1;
    this.pending = new Map();
  }

  async connect() {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(this.wsUrl);
      this.ws.onopen = () => resolve();
      this.ws.onerror = (err) => reject(err);
      this.ws.onmessage = (event) => {
        const msg = JSON.parse(event.data);
        if (msg.method === 'Runtime.exceptionThrown') {
          console.error('[BROWSER EXCEPTION]', JSON.stringify(msg.params.exceptionDetails));
        } else if (msg.method === 'Log.entryAdded') {
          console.log('[BROWSER LOG]', msg.params.entry.text);
        } else if (msg.method === 'Network.responseReceived') {
          if (msg.params.response.status >= 400) {
            console.error('[NETWORK ERROR]', msg.params.response.status, msg.params.response.url);
          }
        } else if (msg.method === 'Runtime.consoleAPICalled') {
          console.log('[BROWSER CONSOLE]', msg.params.type, msg.params.args.map(a => a.value || a.description).join(' '));
        }
        if (msg.id && this.pending.has(msg.id)) {
          const { resolve, reject } = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          if (msg.error) reject(new Error(msg.error.message));
          else resolve(msg.result);
        }
      };
    });
  }

  async send(method, params = {}) {
    const id = this.id++;
    const payload = { id, method, params };
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify(payload));
    });
  }

  async evaluate(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression: `window.__evalPromise__ = (${expression}); window.__evalPromise__`,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      throw new Error(`Eval error: ${JSON.stringify(res.exceptionDetails)}`);
    }
    return res.result?.value;
  }

  close() {
    if (this.ws) {
      this.ws.close();
    }
  }
}

async function main() {
  const browserBin = getBrowserExecutable();
  console.log(`--- Launching browser (${browserBin}) for Verification ---`);
  const userDataDir = path.join(os.tmpdir(), `sentry-test-${Date.now()}`);
  const isLinux = os.platform() === 'linux';
  const browserArgs = [
    '--headless=new',
    '--window-size=1280,800',
    `--remote-debugging-port=${DEBUG_PORT}`,
    '--enable-webgl',
    '--no-first-run',
    '--no-default-browser-check',
    `--user-data-dir=${userDataDir}`,
    'http://localhost:1420/',
  ];
  if (isLinux) {
    browserArgs.push('--no-sandbox', '--disable-setuid-sandbox', '--use-gl=angle', '--use-angle=swiftshader');
  } else if (os.platform() === 'darwin') {
    browserArgs.push('--use-gl=angle', '--use-angle=metal');
  }

  const browserProc = spawn(browserBin, browserArgs, { stdio: 'ignore' });

  try {
    const wsUrl = await getWsUrl();
    console.log('Connected to CDP at:', wsUrl);
    const client = new CdpClient(wsUrl);
    await client.connect();

    // Enable Page, Runtime, Log
    await client.send('Page.enable');
    await client.send('Runtime.enable');
    await client.send('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 800,
      deviceScaleFactor: 1,
      mobile: false,
    }).catch(() => {});
    await client.send('Log.enable').catch(() => {});
    await client.send('Network.enable').catch(() => {});

    await client.send('Page.navigate', { url: 'http://localhost:1420/' });

    // Wait for __SENTRY_DEV__ to be populated
    console.log('Waiting for Sentry app to initialize...');
    let ready = false;
    for (let i = 0; i < 40; i++) {
      try {
        const isReady = await client.evaluate('typeof window.__SENTRY_DEV__ !== "undefined" && window.__SENTRY_DEV__.gl !== null');
        if (isReady) {
          ready = true;
          break;
        }
      } catch (err) {
        // eval error
      }
      await delay(300);
    }

    if (!ready) {
      const href = await client.evaluate('window.location.href').catch(() => 'unknown');
      const title = await client.evaluate('document.title').catch(() => 'unknown');
      const body = await client.evaluate('document.body.innerText').catch(() => 'unknown');
      throw new Error(`Sentry app failed to initialize window.__SENTRY_DEV__. URL=${href}, title=${title}, body=${body.slice(0, 200)}`);
    }
    console.log('Sentry app initialized successfully.\n');

    // TASK 0: Probe GPU Capabilities
    console.log('=====================================================');
    console.log('TASK 0 & 3: GPU Hardware Capabilities (Host Measured)');
    console.log('=====================================================');
    const caps = await client.evaluate(`
      (() => {
        const { probeGpuCapabilities } = window.__SENTRY_DEV__;
        return probeGpuCapabilities();
      })()
    `);
    console.log(JSON.stringify(caps, null, 2));

    // TASK 4: GPU Self-Test (Blend functions & transfer functions)
    console.log('\n=====================================================');
    console.log('TASK 4: GPU Blend Engine Self-Test');
    console.log('=====================================================');
    const selfTest = await client.evaluate(`
      (async () => {
        const fn = window.__SENTRY_DEV__.runGpuSelfTest || window.__SENTRY_DEV__.runBlendSelfTest;
        return await fn();
      })()
    `);
    console.log('Overall Self-Test Passed:', selfTest.passed);
    console.log('Max Absolute Error:', selfTest.maxOverallError, `(target <= ${1/255})`);
    console.table(selfTest.results);

    // First-Image-Load Pixel Readback Check (Verifies preserveDrawingBuffer & double-RAF in CI)
    console.log('\n=====================================================');
    console.log('First-Image-Load Pixel Readback Check (preserveDrawingBuffer)');
    console.log('=====================================================');
    const firstImageReadback = await client.evaluate(`
      (async () => {
        const dev = window.__SENTRY_DEV__;
        if (!dev || !dev.loadSample) {
          return { passed: false, error: 'loadSample not found on __SENTRY_DEV__' };
        }

        const canvas = document.querySelector('canvas.gl-canvas');
        if (!canvas) return { passed: false, error: 'No canvas element' };
        const gl = canvas.getContext('webgl2') || dev.gl;
        const attrs = gl.getContextAttributes();
        let hasPreserveDrawingBuffer = Boolean(attrs && attrs.preserveDrawingBuffer === true);

        // Wait for canvas element to establish layout dimensions in DOM
        for (let i = 0; i < 40; i++) {
          if (canvas.clientWidth > 0 && canvas.clientHeight > 0) break;
          await new Promise((r) => setTimeout(r, 50));
        }

        // Load image through the app's real first-load path
        await dev.loadSample();

        // Wait for image decode, texture upload, and real canvas size resize
        for (let i = 0; i < 40; i++) {
          if (canvas.width > 300 && canvas.height > 150) break;
          await new Promise((r) => setTimeout(r, 50));
        }
        await new Promise((r) => setTimeout(r, 600));

        gl.bindFramebuffer(gl.FRAMEBUFFER, null);

        const canvasWidth = canvas.width;
        const canvasHeight = canvas.height;
        const isRealCanvasSize = canvasWidth > 300 && canvasHeight > 150;

        const centerX = Math.floor(canvasWidth / 2);
        const centerY = Math.floor(canvasHeight / 2);
        const gridW = Math.min(64, canvasWidth);
        const gridH = Math.min(64, canvasHeight);
        const startX = Math.max(0, centerX - Math.floor(gridW / 2));
        const startY = Math.max(0, centerY - Math.floor(gridH / 2));

        // Optional test failure simulations for verify script diagnostics
        const simFail = ${JSON.stringify(process.env.TEST_SIMULATE_FAILURE || null)};
        if (simFail === 'preserveDrawingBuffer') {
          hasPreserveDrawingBuffer = false;
        } else if (simFail === 'opaqueBlack') {
          gl.clearColor(0.0, 0.0, 0.0, 1.0);
          gl.clear(gl.COLOR_BUFFER_BIT);
        } else if (simFail === 'wrongImage') {
          // Simulate wrong image loaded (bright red test canvas)
          gl.clearColor(0.85, 0.15, 0.15, 1.0);
          gl.clear(gl.COLOR_BUFFER_BIT);
        }

        // 1. Read center pixel
        const centerPixel = new Uint8Array(4);
        gl.readPixels(centerX, centerY, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, centerPixel);
        const [cr, cg, cb, ca] = [centerPixel[0], centerPixel[1], centerPixel[2], centerPixel[3]];

        // 2. Read 64x64 grid around center to compute mean luminance and byte/pixel counts
        const gridPixels = new Uint8Array(gridW * gridH * 4);
        gl.readPixels(startX, startY, gridW, gridH, gl.RGBA, gl.UNSIGNED_BYTE, gridPixels);

        let totalLum = 0;
        let nonZeroPixelCount = 0;
        let nonZeroByteCount = 0;
        let isOpaqueBlack = true;
        for (let i = 0; i < gridPixels.length; i += 4) {
          const r = gridPixels[i];
          const g = gridPixels[i + 1];
          const b = gridPixels[i + 2];
          const a = gridPixels[i + 3];
          if (r > 0 || g > 0 || b > 0) {
            isOpaqueBlack = false;
          }
          if (r > 0 || g > 0 || b > 0 || a > 0) {
            nonZeroPixelCount++;
          }
          const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
          totalLum += lum;
        }
        for (let i = 0; i < gridPixels.length; i++) {
          if (gridPixels[i] > 0) {
            nonZeroByteCount++;
          }
        }
        const pixelCount = gridW * gridH;
        const meanLuminance = parseFloat((totalLum / pixelCount).toFixed(2));

        // Re-baselined reference targets for the fixed 1280x800 viewport (canvas layout ~495x734)
        // Values measured from a known-good run with the licensed test image loaded on startup
        const READBACK_BASELINE = {
          targetCenter: [98, 109, 126, 255], // Center pixel RGBA
          targetMeanLum: 101.55,              // Mean perceptual luminance of 64x64 grid around center
          centerTolerance: 4,                 // Per-channel tolerance: |actual - target| <= 4
          lumTolerance: 3.0,                  // Mean luminance tolerance: |actual - target| <= 3.0
        };

        const centerMatch = (
          Math.abs(cr - READBACK_BASELINE.targetCenter[0]) <= READBACK_BASELINE.centerTolerance &&
          Math.abs(cg - READBACK_BASELINE.targetCenter[1]) <= READBACK_BASELINE.centerTolerance &&
          Math.abs(cb - READBACK_BASELINE.targetCenter[2]) <= READBACK_BASELINE.centerTolerance &&
          ca === READBACK_BASELINE.targetCenter[3]
        );
        const lumMatch = Math.abs(meanLuminance - READBACK_BASELINE.targetMeanLum) <= READBACK_BASELINE.lumTolerance;

        let error = null;
        if (!hasPreserveDrawingBuffer) {
          error = 'preserveDrawingBuffer is false (buffer cleared on swap)';
        } else if (!isRealCanvasSize) {
          error = 'Canvas buffer was not resized to real layout dimensions (remained default 300x150)';
        } else if (isOpaqueBlack) {
          error = 'Buffer is opaque black (R=0, G=0, B=0)';
        } else if (!centerMatch) {
          error = 'Center pixel [' + cr + ',' + cg + ',' + cb + ',' + ca + '] deviates from expected [' + READBACK_BASELINE.targetCenter.join(',') + '] (tolerance ' + READBACK_BASELINE.centerTolerance + ')';
        } else if (!lumMatch) {
          error = 'Mean luminance ' + meanLuminance + ' deviates from expected ' + READBACK_BASELINE.targetMeanLum + ' (tolerance ' + READBACK_BASELINE.lumTolerance + ')';
        }

        const passed = hasPreserveDrawingBuffer && isRealCanvasSize && !isOpaqueBlack && centerMatch && lumMatch;

        return {
          passed,
          hasPreserveDrawingBuffer,
          isRealCanvasSize,
          canvasWidth,
          canvasHeight,
          centerPixel: [cr, cg, cb, ca],
          targetCenter: READBACK_BASELINE.targetCenter,
          centerTolerance: READBACK_BASELINE.centerTolerance,
          meanLuminance,
          targetMeanLum: READBACK_BASELINE.targetMeanLum,
          lumTolerance: READBACK_BASELINE.lumTolerance,
          isOpaqueBlack,
          nonZeroPixelCount,
          totalPixelsSampled: pixelCount,
          nonZeroByteCount,
          totalBytesSampled: gridPixels.length,
          error,
        };
      })()
    `);
    console.log('First-Image-Load Pixel Readback:', firstImageReadback);

    if (!firstImageReadback.passed) {
      throw new Error(`preserveDrawingBuffer pixel readback failed: ${firstImageReadback.error}`);
    }

    if (process.argv.includes('--self-test-only') || process.env.SELF_TEST_ONLY === 'true') {
      console.log('\n--- Self-Test Only Mode Completed ---');
      client.close();
      browserProc.kill();
      if (!selfTest.passed || !firstImageReadback.passed) {
        process.exit(1);
      }
      return;
    }

    // Load sample image
    console.log('\n=====================================================');
    console.log('Loading Sample Image (1920x1080)...');
    console.log('=====================================================');
    await client.evaluate(`
      (() => {
        window.__SENTRY_DEV__.loadSample();
      })()
    `);
    await delay(500);

    // TASK 3 & ACCEPTANCE: 8 layers stacked + slider drag measurement
    console.log('\n=====================================================');
    console.log('TASK 3: 8-Layer Stack & Mid-Stack Slider Drag Telemetry');
    console.log('=====================================================');
    const stackTelemetry = await client.evaluate(`
      (async () => {
        const { layerStore, compositor } = window.__SENTRY_DEV__;
        
        // Add 8 layers: alternating Exposure and Solid Color
        const blendModes = ['Normal', 'Multiply', 'Screen', 'Overlay', 'Lighten', 'Soft Light'];
        for (let i = 0; i < 8; i++) {
          if (i % 2 === 0) {
            layerStore.addEffectLayer('exposure');
          } else {
            layerStore.addEffectLayer('solid_color');
          }
          const state = layerStore.getState();
          const added = state.layers[state.layers.length - 1];
          layerStore.setBlendMode(added.id, blendModes[i % blendModes.length]);
          layerStore.setOpacity(added.id, 0.85);
        }

        // Allow render to settle
        await new Promise(r => setTimeout(r, 200));

        const state8 = layerStore.getState();
        const midLayer = state8.layers.find((l, idx) => idx >= 3 && l.effectId === 'exposure') || state8.layers[3];
        layerStore.setActiveLayer(midLayer.id);

        // Perform slider drag simulation on midLayer
        layerStore.beginTransaction();
        const renderTimes = [];
        for (let step = 0; step < 10; step++) {
          const val = -1.0 + step * 0.2;
          layerStore.updateParams(midLayer.id, { kind: 'exposure', ev: val });
          // Flush render synchronously to measure per-render ms
          const t0 = performance.now();
          compositor.render(layerStore.getState(), 2048, 1152);
          const t1 = performance.now();
          renderTimes.push(t1 - t0);
        }
        layerStore.commit();

        const avgRenderMs = renderTimes.reduce((a, b) => a + b, 0) / renderTimes.length;
        const minRenderMs = Math.min(...renderTimes);
        const maxRenderMs = Math.max(...renderTimes);

        return {
          totalLayers: layerStore.getState().layers.length,
          midLayerName: midLayer.name,
          prefixCacheHit: compositor.diagnostics.prefixCacheHit,
          proxyResolution: compositor.diagnostics.proxyResolution,
          avgRenderMs: parseFloat(avgRenderMs.toFixed(2)),
          minRenderMs: parseFloat(minRenderMs.toFixed(2)),
          maxRenderMs: parseFloat(maxRenderMs.toFixed(2)),
          diagnostics: compositor.diagnostics,
        };
      })()
    `);
    console.log('8-Layer Stack Slider Drag Telemetry:', JSON.stringify(stackTelemetry, null, 2));

    // ACCEPTANCE: Idle zero GL calls verification
    console.log('\n=====================================================');
    console.log('ACCEPTANCE: Idle GL Calls Verification');
    console.log('=====================================================');
    const idleCheck = await client.evaluate(`
      (async () => {
        const { compositor } = window.__SENTRY_DEV__;
        const initialCalls = compositor.diagnostics.glCallCount;
        
        // Wait 300ms of idle time
        await new Promise(r => setTimeout(r, 300));
        const afterIdleCalls = compositor.diagnostics.glCallCount;
        
        return {
          initialCalls,
          afterIdleCalls,
          diffCalls: afterIdleCalls - initialCalls,
          isZeroIdle: (afterIdleCalls - initialCalls) === 0
        };
      })()
    `);
    console.log('Idle GL calls check:', idleCheck);

    // ACCEPTANCE: Live GPU resources (FBO / Texture counts flat over 100 add/remove)
    console.log('\n=====================================================');
    console.log('ACCEPTANCE: 100 Layer Add/Remove Resource Leak Test');
    console.log('=====================================================');
    const leakCheck = await client.evaluate(`
      (async () => {
        const { layerStore, compositor } = window.__SENTRY_DEV__;
        
        // Render once to settle
        compositor.render(layerStore.getState(), 2048, 1152);
        const initialTextures = compositor.diagnostics.activeTexturesCount;
        const initialFbos = compositor.diagnostics.activeFboCount;

        // Add and remove 100 layers
        for (let i = 0; i < 100; i++) {
          layerStore.addEffectLayer('solid_color');
          const s = layerStore.getState();
          const tempLayer = s.layers[s.layers.length - 1];
          compositor.render(s, 2048, 1152);
          layerStore.removeLayer(tempLayer.id);
          compositor.render(layerStore.getState(), 2048, 1152);
        }

        const finalTextures = compositor.diagnostics.activeTexturesCount;
        const finalFbos = compositor.diagnostics.activeFboCount;

        return {
          initialTextures,
          initialFbos,
          finalTextures,
          finalFbos,
          texturesFlat: initialTextures === finalTextures,
          fbosFlat: initialFbos === finalFbos
        };
      })()
    `);
    console.log('Resource Flatness check (100 layers):', leakCheck);

    // TASK 0 & ACCEPTANCE: Context Loss & Recovery test
    console.log('\n=====================================================');
    console.log('TASK 0: WebGL Context Loss & Recovery Test');
    console.log('=====================================================');
    const contextLossTest = await client.evaluate(`
      (async () => {
        const { gl } = window.__SENTRY_DEV__;
        const ext = gl.getExtension('WEBGL_lose_context');
        if (!ext) return { supported: false };

        const lostBefore = gl.isContextLost();
        ext.loseContext();
        const lostDuring = gl.isContextLost();
        
        // Check UI indicator
        const badgeDuring = document.querySelector('.context-lost-badge');
        const badgeText = badgeDuring ? badgeDuring.textContent : null;

        // Restore context
        await new Promise(r => setTimeout(r, 200));
        ext.restoreContext();
        await new Promise(r => setTimeout(r, 300));
        const lostAfter = gl.isContextLost();

        return {
          supported: true,
          lostBefore,
          lostDuring,
          badgeVisibleDuring: badgeText !== null,
          badgeText,
          lostAfterRecovery: lostAfter,
          recoverySuccessful: !lostAfter
        };
      })()
    `);
    console.log('Context Loss & Recovery result:', contextLossTest);

    // History undo/redo test
    console.log('\n=====================================================');
    console.log('TASK 1: Undo/Redo & Slider Drag Transaction Coalescing');
    console.log('=====================================================');
    const historyTest = await client.evaluate(`
      (() => {
        const { layerStore } = window.__SENTRY_DEV__;
        const initialCount = layerStore.getState().layers.length;

        // 1. Transaction test: multiple slider updates coalesced into 1 history step
        const activeId = layerStore.getState().activeLayerId;
        layerStore.beginTransaction();
        layerStore.setOpacity(activeId, 0.5);
        layerStore.setOpacity(activeId, 0.6);
        layerStore.setOpacity(activeId, 0.7);
        layerStore.commit();

        const canUndoAfterDrag = layerStore.canUndo;
        layerStore.undo(); // Should undo all 3 slider updates in 1 step!
        const opacityAfterUndo = layerStore.getState().layers.find(l => l.id === activeId)?.opacity;

        layerStore.redo(); // Should restore to 0.7
        const opacityAfterRedo = layerStore.getState().layers.find(l => l.id === activeId)?.opacity;

        return {
          canUndoAfterDrag,
          opacityAfterUndo,
          opacityAfterRedo,
          coalescingPassed: opacityAfterRedo === 0.7
        };
      })()
    `);
    console.log('History Coalescing & Undo/Redo result:', historyTest);

    client.close();
  } finally {
    browserProc.kill();
    console.log('\n--- Verification Script Completed ---');
  }
}

main().catch((err) => {
  console.error('Verification failed with error:', err);
  process.exit(1);
});
