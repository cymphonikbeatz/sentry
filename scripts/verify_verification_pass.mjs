import { spawn } from 'child_process';
import os from 'os';
import fs from 'fs';
import path from 'path';

const DEBUG_PORT = 9222;

function delay(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function getWsUrl() {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`);
      if (res.ok) {
        const list = await res.json();
        const appPage = list.find((p) => p.url && p.url.includes('1420'));
        if (appPage && appPage.webSocketDebuggerUrl) return appPage.webSocketDebuggerUrl;
        const regularPage = list.find((p) => p.type === 'page');
        if (regularPage && regularPage.webSocketDebuggerUrl) return regularPage.webSocketDebuggerUrl;
      }
    } catch {}
    await delay(300);
  }
  throw new Error('Could not find remote debugging websocket URL');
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
      throw new Error(`CDP Eval Error: ${JSON.stringify(res.exceptionDetails)}`);
    }
    return res.result ? res.result.value : undefined;
  }

  close() {
    if (this.ws) this.ws.close();
  }
}

function calcStats(nums) {
  if (!nums || nums.length === 0) return { mean: 0, p95: 0, min: 0, max: 0 };
  const sorted = [...nums].sort((a, b) => a - b);
  const sum = sorted.reduce((a, b) => a + b, 0);
  const mean = sum / sorted.length;
  const p95Idx = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95));
  return {
    mean: parseFloat(mean.toFixed(3)),
    p95: parseFloat(sorted[p95Idx].toFixed(3)),
    min: parseFloat(sorted[0].toFixed(3)),
    max: parseFloat(sorted[sorted.length - 1].toFixed(3)),
  };
}

async function main() {
  const browserBin = '/Applications/Opera.app/Contents/MacOS/Opera';
  const userDataDir = path.join(os.tmpdir(), `sentry-verif-${Date.now()}`);
  const browserArgs = [
    '--headless=new',
    `--remote-debugging-port=${DEBUG_PORT}`,
    '--enable-webgl',
    '--no-first-run',
    '--no-default-browser-check',
    `--user-data-dir=${userDataDir}`,
    '--use-gl=angle',
    '--use-angle=metal',
    '--window-size=1440,900',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows',
    'http://localhost:1420/',
  ];

  console.log('Launching headless Opera with Metal Angle...');
  const browserProc = spawn(browserBin, browserArgs, { stdio: 'ignore' });

  try {
    const wsUrl = await getWsUrl();
    console.log('Connected to CDP at:', wsUrl);
    const client = new CdpClient(wsUrl);
    await client.connect();
    await client.send('Page.enable');
    await client.send('Runtime.enable');

    // Wait for Sentry app to initialize
    console.log('Waiting for Sentry WebGL context and __SENTRY_DEV__...');
    let ready = false;
    for (let i = 0; i < 50; i++) {
      ready = await client.evaluate('typeof window.__SENTRY_DEV__ !== "undefined" && window.__SENTRY_DEV__.gl !== null');
      if (ready) break;
      await delay(200);
    }
    if (!ready) throw new Error('Sentry dev context did not become ready');

    // Load sample image
    console.log('Loading sample image...');
    await client.evaluate('window.__SENTRY_DEV__.loadSample()');
    await delay(500);

    const results = await client.evaluate(`(async () => {
      const { gl, compositor, layerStore } = window.__SENTRY_DEV__;
      const timerExt = gl.getExtension('EXT_disjoint_timer_query_webgl2');

      const renderer = gl.getParameter(gl.RENDERER);
      console.log('Renderer:', renderer);

      // Build realistic multi-effect stack
      // 1. Base image (loaded)
      // 2. Curves effect
      const curvesLayer = layerStore.addEffectLayer('curves');
      // 3. HSL effect
      const hslLayer = layerStore.addEffectLayer('hsl');
      // 4. Halation
      const halationLayer = layerStore.addEffectLayer('halation');
      // 5. Bloom
      const bloomLayer = layerStore.addEffectLayer('bloom');
      // 6. Grain
      const grainLayer = layerStore.addEffectLayer('grain');

      // 7. Image Layer with simulated texture
      const imgLayer = layerStore.addImageLayer({
        name: 'Verification Overlay Image',
        scale: 0.8,
        maintainAspectRatio: true,
      });

      // Upload a test pattern texture for the image layer
      const imgW = 800;
      const imgH = 600;
      const imgTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, imgTex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      const imgPixels = new Uint8Array(imgW * imgH * 4);
      for (let i = 0; i < imgW * imgH; i++) {
        imgPixels[i * 4 + 0] = (i % 256);
        imgPixels[i * 4 + 1] = ((i * 3) % 256);
        imgPixels[i * 4 + 2] = 220;
        imgPixels[i * 4 + 3] = 255;
      }
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, imgW, imgH, 0, gl.RGBA, gl.UNSIGNED_BYTE, imgPixels);
      compositor.setImageLayerTexture(imgLayer.id, imgTex, imgW, imgH);

      // Add a high-res R8 mask to the Image Layer
      const maskW = compositor.baseWidth || 1920;
      const maskH = compositor.baseHeight || 1080;
      const maskBuffer = new Uint8Array(maskW * maskH);
      const cx = maskW / 2;
      const cy = maskH / 2;
      const r = Math.min(maskW, maskH) * 0.35;
      for (let y = 0; y < maskH; y++) {
        for (let x = 0; x < maskW; x++) {
          const d = Math.hypot(x - cx, y - cy);
          maskBuffer[y * maskW + x] = d < r ? 255 : 0;
        }
      }

      layerStore.setLayerMask(imgLayer.id, {
        id: 'verif-mask-1',
        enabled: true,
        inverted: false,
        width: maskW,
        height: maskH,
        data: maskBuffer,
        density: 1.0,
        feather: 0,
      });

      // Warm up compositor
      await compositor.renderWithTimerQuery(layerStore.getState(), 2048, 1152);

      // ======================================================================
      // 1. FEATHER SLIDER DRAG PERFORMANCE
      // ======================================================================
      const featherTimesMs = [];
      const featherTimesNs = [];
      const initialMaskDataRef = layerStore.getState().layers.find(l => l.id === imgLayer.id).mask.data;

      layerStore.beginTransaction();
      for (let step = 0; step < 20; step++) {
        const featherVal = step * 2.5; // 0px to 47.5px
        layerStore.setLayerMaskFeather(imgLayer.id, featherVal);
        const tq = await compositor.renderWithTimerQuery(layerStore.getState(), 2048, 1152);
        featherTimesMs.push(tq.durationMs);
        featherTimesNs.push(tq.elapsedNs);
      }
      layerStore.commit();

      const finalMaskDataRef = layerStore.getState().layers.find(l => l.id === imgLayer.id).mask.data;
      const maskBufferReprocessed = initialMaskDataRef !== finalMaskDataRef;

      // ======================================================================
      // 2. TRANSFORM LAYER DRAG PERFORMANCE & UNDO COALESCING
      // ======================================================================
      const initialPastLength = layerStore.pastLength;
      const initialParams = { ...layerStore.getState().layers.find(l => l.id === imgLayer.id).params };

      const transformTimesMs = [];
      const transformTimesNs = [];

      layerStore.beginTransaction();
      for (let frame = 0; frame < 30; frame++) {
        const progress = frame / 30;
        const scaleVal = 0.8 + 0.3 * Math.sin(progress * Math.PI);
        const rotVal = progress * 45; // 0 to 45 degrees
        const offX = 0.05 * Math.sin(progress * Math.PI * 2);
        const offY = 0.05 * Math.cos(progress * Math.PI * 2);

        layerStore.updateParams(imgLayer.id, {
          ...imgLayer.params,
          scale: scaleVal,
          rotation: rotVal,
          offsetX: offX,
          offsetY: offY,
        });

        const tq = await compositor.renderWithTimerQuery(layerStore.getState(), 2048, 1152);
        transformTimesMs.push(tq.durationMs);
        transformTimesNs.push(tq.elapsedNs);
      }
      layerStore.commit();

      const postTransformPastLength = layerStore.pastLength;
      const transformCoalescedSteps = postTransformPastLength - initialPastLength;

      // Undo the transform
      layerStore.undo();
      const revertedParams = { ...layerStore.getState().layers.find(l => l.id === imgLayer.id).params };
      const undoRevertedSuccessfully = Math.abs((revertedParams.scale || 0.8) - (initialParams.scale || 0.8)) < 1e-4;

      // Redo back to transformed state
      layerStore.redo();

      // ======================================================================
      // 3. APPLY MASK 100-CYCLE LEAK TEST
      // ======================================================================
      // Warm up with 1 cycle
      {
        const maskData = new Uint8Array(maskW * maskH);
        maskData.fill(180);
        layerStore.setLayerMask(imgLayer.id, {
          id: 'leak-warmup-mask',
          enabled: true,
          inverted: false,
          width: maskW,
          height: maskH,
          data: maskData,
        });
        compositor.render(layerStore.getState());
        layerStore.applyLayerMask(imgLayer.id);
        compositor.render(layerStore.getState());
      }

      const diagBefore = compositor.diagnostics;
      const texturesBefore = diagBefore.activeTexturesCount;
      const fboBefore = diagBefore.activeFboCount;

      const pastBeforeApply = layerStore.pastLength;

      for (let cycle = 0; cycle < 100; cycle++) {
        const maskData = new Uint8Array(maskW * maskH);
        maskData.fill(200);
        layerStore.setLayerMask(imgLayer.id, {
          id: 'bake-mask-' + cycle,
          enabled: true,
          inverted: false,
          width: maskW,
          height: maskH,
          data: maskData,
        });
        compositor.render(layerStore.getState());
        layerStore.applyLayerMask(imgLayer.id);
        compositor.render(layerStore.getState());
      }

      const diagAfter100 = compositor.diagnostics;
      const texturesAfter100 = diagAfter100.activeTexturesCount;
      const fboAfter100 = diagAfter100.activeFboCount;

      const leakTestPassed = (texturesBefore === texturesAfter100) && (fboBefore === fboAfter100);

      // Verify Apply Mask undo step
      // The last operation in the loop was applyLayerMask
      const pastAfterApply = layerStore.pastLength;
      layerStore.undo(); // Should restore mask
      const layerWithMaskRestored = layerStore.getState().layers.find(l => l.id === imgLayer.id);
      const applyMaskUndoPassed = Boolean(layerWithMaskRestored && layerWithMaskRestored.mask !== null);

      return {
        renderer,
        timerExtSupported: Boolean(timerExt),
        featherBenchmark: {
          timesMs: featherTimesMs,
          maskBufferReprocessed,
        },
        transformBenchmark: {
          timesMs: transformTimesMs,
          transformCoalescedSteps,
          undoRevertedSuccessfully,
        },
        applyMaskLeakTest: {
          passed: leakTestPassed,
          texturesBefore,
          texturesAfter100,
          fboBefore,
          fboAfter100,
          applyMaskUndoPassed,
        },
      };
    })()`);

    results.featherBenchmark.statsMs = calcStats(results.featherBenchmark.timesMs);
    results.transformBenchmark.statsMs = calcStats(results.transformBenchmark.timesMs);

    console.log('RESULTS:', JSON.stringify(results, null, 2));
    fs.writeFileSync(
      path.join(path.dirname(new URL(import.meta.url).pathname), 'verification_results.json'),
      JSON.stringify(results, null, 2)
    );

  } finally {
    try { browserProc.kill(); } catch {}
  }
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
