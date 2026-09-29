import { spawn } from 'child_process';
import os from 'os';
import fs from 'fs';
import path from 'path';

const DEBUG_PORT = 9222;
const ARTIFACT_DIR = '/Users/macbookpro/.gemini/antigravity-ide/brain/332d0c3f-ca13-4d0a-bf7d-f765510a4112';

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

  async captureScreenshot(clip = null) {
    const params = { format: 'png' };
    if (clip) params.clip = clip;
    const res = await this.send('Page.captureScreenshot', params);
    return Buffer.from(res.data, 'base64');
  }

  close() {
    if (this.ws) this.ws.close();
  }
}

async function main() {
  const browserBin = '/Applications/Opera.app/Contents/MacOS/Opera';
  const userDataDir = path.join(os.tmpdir(), `sentry-p4-inv-${Date.now()}`);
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

  console.log('Launching headless browser with ANGLE Metal...');
  const browserProc = spawn(browserBin, browserArgs, { stdio: 'ignore' });

  try {
    const wsUrl = await getWsUrl();
    console.log('Connected to CDP at:', wsUrl);
    const client = new CdpClient(wsUrl);
    await client.connect();
    await client.send('Page.enable');
    await client.send('Runtime.enable');
    await client.send('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await client.send('Page.navigate', { url: 'http://localhost:1420/' });

    let ready = false;
    for (let i = 0; i < 40; i++) {
      try {
        const isReady = await client.evaluate('typeof window.__SENTRY_DEV__ !== "undefined" && window.__SENTRY_DEV__.gl !== null');
        if (isReady) { ready = true; break; }
      } catch {}
      await delay(300);
    }
    if (!ready) throw new Error('Sentry dev harness not ready');
    console.log('Sentry harness ready.');

    // Load sample image
    console.log('Loading sample image...');
    await client.evaluate(`window.__SENTRY_DEV__.loadSample()`);
    await delay(800);

    console.log('Starting Phase 4 Verifications & Benchmarks...\n');

    const results = await client.evaluate(`
      (async () => {
        window.__PAUSE_CANVAS_RAF__ = true;
        const { gl, compositor, layerStore, runGpuSelfTest } = window.__SENTRY_DEV__;
        const timerExt = gl.getExtension('EXT_disjoint_timer_query_webgl2');
        const dbg = gl.getExtension('WEBGL_debug_renderer_info');
        const renderer = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);

        function calcStats(arr) {
          if (!arr || arr.length === 0) return { min: 0, median: 0, max: 0, mean: 0, stddev: 0 };
          const sorted = [...arr].sort((a, b) => a - b);
          const min = sorted[0];
          const max = sorted[sorted.length - 1];
          const mid = Math.floor(sorted.length / 2);
          const median = sorted.length % 2 !== 0 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
          const mean = arr.reduce((a, b) => a + b, 0) / arr.length;
          const variance = arr.reduce((acc, val) => acc + Math.pow(val - mean, 2), 0) / arr.length;
          const stddev = Math.sqrt(variance);
          return { min, median, max, mean, stddev };
        }

        function resetStack() {
          layerStore.newProject();
        }

        // ====================================================================
        // TEST 1: Zero Idle GL Calls Over 5 Seconds
        // ====================================================================
        console.log('Testing zero idle GL calls over 5s...');
        let idleDrawCalls = 0;
        const origDrawArrays = gl.drawArrays.bind(gl);
        const origDrawElements = gl.drawElements.bind(gl);
        gl.drawArrays = function(...args) { idleDrawCalls++; return origDrawArrays(...args); };
        gl.drawElements = function(...args) { idleDrawCalls++; return origDrawElements(...args); };

        // Ensure canvas settled and unpaused for 5 seconds
        window.__PAUSE_CANVAS_RAF__ = false;
        await new Promise(r => setTimeout(r, 5000));
        window.__PAUSE_CANVAS_RAF__ = true;

        gl.drawArrays = origDrawArrays;
        gl.drawElements = origDrawElements;

        const zeroIdleCallsPassed = idleDrawCalls === 0;

        // ====================================================================
        // TEST 2: Memory Leak Test (100 Add/Remove Cycles with Masked & Image Layers)
        // ====================================================================
        // Warm up by executing 1 cycle to establish pool working capacity
        {
          const l1 = layerStore.addEffectLayer('curves');
          const l2 = layerStore.addEffectLayer('hsl');
          const l3 = layerStore.addImageLayer('Warmup Image');
          compositor.render(layerStore.getState());
          layerStore.removeLayer(l1.id);
          layerStore.removeLayer(l2.id);
          layerStore.removeLayer(l3.id);
          compositor.render(layerStore.getState());
        }

        const diagBefore = compositor.diagnostics;
        const texturesBefore = diagBefore.activeTexturesCount;
        const fboBefore = diagBefore.activeFboCount;

        for (let cycle = 0; cycle < 100; cycle++) {
          const l1 = layerStore.addEffectLayer('curves');
          const l2 = layerStore.addEffectLayer('hsl');
          const l3 = layerStore.addImageLayer('Cycle Image');

          // Add mask to l1
          const dims = compositor.baseDimensions;
          const w = dims.width || 1920;
          const h = dims.height || 1080;
          const maskData = new Uint8Array(w * h);
          maskData.fill(200);
          layerStore.setLayerMask(l1.id, {
            id: 'mask-cycle-' + cycle,
            enabled: true,
            inverted: false,
            width: w,
            height: h,
            data: maskData,
          });

          // Render proxy and target
          compositor.render(layerStore.getState());

          // Clean up
          layerStore.removeLayer(l1.id);
          layerStore.removeLayer(l2.id);
          layerStore.removeLayer(l3.id);
        }

        // Render once to clean up released pool resources
        compositor.render(layerStore.getState());
        const diagAfter100 = compositor.diagnostics;
        const texturesAfter100 = diagAfter100.activeTexturesCount;
        const fboAfter100 = diagAfter100.activeFboCount;
        const leakTestPassed = (texturesBefore === texturesAfter100) && (fboBefore === fboAfter100);

        // ====================================================================
        // TEST 3: Context-Loss Recovery Test
        // ====================================================================
        console.log('Testing WebGL context loss recovery...');
        resetStack();
        const testLayer = layerStore.addEffectLayer('curves');
        const loseExt = gl.getExtension('WEBGL_lose_context');
        let contextLossHandled = false;

        if (loseExt) {
          loseExt.loseContext();
          const isLost = gl.isContextLost();
          await new Promise(r => setTimeout(r, 200));
          loseExt.restoreContext();
          await new Promise(r => setTimeout(r, 500));
          // Verify render passes after restore
          try {
            compositor.render(layerStore.getState());
            contextLossHandled = true;
          } catch (e) {
            contextLossHandled = false;
          }
        }
        resetStack();

        // ====================================================================
        // TEST 4: 20-Run Timing Stats Benchmark (Scene A, Scene B, Full Phase 4 Stack)
        // ====================================================================
        console.log('Benchmarking Scene A, Scene B, and Full Phase 4 Stack (20 runs each)...');

        // Condition 1 & 2: Scene A (Phase 2 stack: 8 layers)
        resetStack();
        const blendModes = ['Normal', 'Multiply', 'Screen', 'Overlay', 'Lighten', 'Soft Light'];
        for (let i = 0; i < 8; i++) {
          if (i % 2 === 0) layerStore.addEffectLayer('exposure');
          else layerStore.addEffectLayer('solid_color');
          const s = layerStore.getState();
          const added = s.layers[s.layers.length - 1];
          layerStore.setBlendMode(added.id, blendModes[i % blendModes.length]);
          layerStore.setOpacity(added.id, 0.85);
        }
        const sceneALayers = layerStore.getState().layers;
        const midLayerA = sceneALayers[3];
        const topLayerA = sceneALayers[sceneALayers.length - 1];

        // Scene A Settled
        layerStore.setActiveLayer(topLayerA.id);
        await compositor.renderWithTimerQuery(layerStore.getState(), 2048, 1152);
        const sceneA_settled_tq_ns = [];
        const sceneA_settled_tq_ms = [];
        const sceneA_settled_sync_ms = [];
        for (let r = 0; r < 20; r++) {
          const tq = await compositor.renderWithTimerQuery(layerStore.getState(), 2048, 1152);
          sceneA_settled_tq_ns.push(tq.elapsedNs);
          sceneA_settled_tq_ms.push(tq.durationMs);
          const sync = compositor.renderWithSync(layerStore.getState(), 2048, 1152);
          sceneA_settled_sync_ms.push(sync.durationMs);
        }

        // Scene A Drag
        layerStore.setActiveLayer(midLayerA.id);
        await compositor.renderWithTimerQuery(layerStore.getState(), 2048, 1152);
        const sceneA_drag_tq_ns = [];
        const sceneA_drag_tq_ms = [];
        const sceneA_drag_sync_ms = [];
        layerStore.beginTransaction();
        for (let r = 0; r < 20; r++) {
          layerStore.updateParams(midLayerA.id, { kind: 'exposure', ev: -1.0 + (r % 10) * 0.2 });
          const tq = await compositor.renderWithTimerQuery(layerStore.getState(), 2048, 1152);
          sceneA_drag_tq_ns.push(tq.elapsedNs);
          sceneA_drag_tq_ms.push(tq.durationMs);
          layerStore.updateParams(midLayerA.id, { kind: 'exposure', ev: -1.0 + ((r + 1) % 10) * 0.2 });
          const sync = compositor.renderWithSync(layerStore.getState(), 2048, 1152);
          sceneA_drag_sync_ms.push(sync.durationMs);
        }
        layerStore.commit();

        // Condition 3 & 4: Scene B (Phase 3 Halation stack: 7 effects + secondary image)
        resetStack();
        layerStore.addEffectLayer('split_tone');
        layerStore.addEffectLayer('soft_focus');
        layerStore.addEffectLayer('bloom');
        layerStore.addEffectLayer('fringing');
        layerStore.addEffectLayer('light_streak');
        layerStore.addEffectLayer('vignette');
        layerStore.addEffectLayer('grain');
        layerStore.addImageLayer('Texture Overlay');
        const sceneBLayers = layerStore.getState().layers;
        const bloomLayer = sceneBLayers.find(l => l.effectId === 'bloom') || sceneBLayers[3];
        const topLayerB = sceneBLayers[sceneBLayers.length - 1];

        // Scene B Settled
        layerStore.setActiveLayer(topLayerB.id);
        await compositor.renderWithTimerQuery(layerStore.getState(), 2048, 1152);
        const sceneB_settled_tq_ns = [];
        const sceneB_settled_tq_ms = [];
        const sceneB_settled_sync_ms = [];
        for (let r = 0; r < 20; r++) {
          const tq = await compositor.renderWithTimerQuery(layerStore.getState(), 2048, 1152);
          sceneB_settled_tq_ns.push(tq.elapsedNs);
          sceneB_settled_tq_ms.push(tq.durationMs);
          const sync = compositor.renderWithSync(layerStore.getState(), 2048, 1152);
          sceneB_settled_sync_ms.push(sync.durationMs);
        }

        // Scene B Drag
        layerStore.setActiveLayer(bloomLayer.id);
        await compositor.renderWithTimerQuery(layerStore.getState(), 2048, 1152);
        const sceneB_drag_tq_ns = [];
        const sceneB_drag_tq_ms = [];
        const sceneB_drag_sync_ms = [];
        layerStore.beginTransaction();
        for (let r = 0; r < 20; r++) {
          layerStore.updateParams(bloomLayer.id, { ...bloomLayer.params, strength: 0.2 + (r % 10) * 0.05 });
          const tq = await compositor.renderWithTimerQuery(layerStore.getState(), 2048, 1152);
          sceneB_drag_tq_ns.push(tq.elapsedNs);
          sceneB_drag_tq_ms.push(tq.durationMs);
          layerStore.updateParams(bloomLayer.id, { ...bloomLayer.params, strength: 0.2 + ((r + 1) % 10) * 0.05 });
          const sync = compositor.renderWithSync(layerStore.getState(), 2048, 1152);
          sceneB_drag_sync_ms.push(sync.durationMs);
        }
        layerStore.commit();

        // Condition 5 & 6: Full Phase 4 Stack
        // (Base + Split Tone + Bloom + Grain + Curves + HSL + White Balance + Gaussian Blur + Sharpen + Dust/Scratches + Light Leaks + Paper Texture + Layer Mask)
        resetStack();
        layerStore.addEffectLayer('split_tone');
        layerStore.addEffectLayer('bloom');
        layerStore.addEffectLayer('curves');
        layerStore.addEffectLayer('hsl');
        layerStore.addEffectLayer('white_balance');
        layerStore.addEffectLayer('gaussian_blur');
        layerStore.addEffectLayer('sharpen');
        layerStore.addEffectLayer('dust_and_scratches');
        layerStore.addEffectLayer('light_leaks');
        layerStore.addEffectLayer('paper_texture');
        layerStore.addEffectLayer('grain');

        // Add mask to curves layer
        const p4Layers = layerStore.getState().layers;
        const curvesLayer = p4Layers.find(l => l.effectId === 'curves');
        if (curvesLayer) {
          const dims = compositor.baseDimensions;
          const w = dims.width || 1920;
          const h = dims.height || 1080;
          const maskData = new Uint8Array(w * h);
          // High-frequency circular radial mask
          const cx = w / 2;
          const cy = h / 2;
          const radius = Math.min(w, h) * 0.35;
          for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
              const dist = Math.hypot(x - cx, y - cy);
              const val = Math.max(0, Math.min(255, Math.round((dist / radius) * 255)));
              maskData[y * w + x] = val;
            }
          }
          layerStore.setLayerMask(curvesLayer.id, {
            id: 'mask-p4-full',
            enabled: true,
            inverted: false,
            width: w,
            height: h,
            data: maskData,
          });
        }

        const wbLayer = p4Layers.find(l => l.effectId === 'white_balance') || p4Layers[4];
        const topLayerP4 = p4Layers[p4Layers.length - 1];

        // Phase 4 Settled
        layerStore.setActiveLayer(topLayerP4.id);
        await compositor.renderWithTimerQuery(layerStore.getState(), 2048, 1152);
        const p4_settled_tq_ns = [];
        const p4_settled_tq_ms = [];
        const p4_settled_sync_ms = [];
        for (let r = 0; r < 20; r++) {
          const tq = await compositor.renderWithTimerQuery(layerStore.getState(), 2048, 1152);
          p4_settled_tq_ns.push(tq.elapsedNs);
          p4_settled_tq_ms.push(tq.durationMs);
          const sync = compositor.renderWithSync(layerStore.getState(), 2048, 1152);
          p4_settled_sync_ms.push(sync.durationMs);
        }

        // Phase 4 Drag (editing White Balance temperature)
        layerStore.setActiveLayer(wbLayer.id);
        await compositor.renderWithTimerQuery(layerStore.getState(), 2048, 1152);
        const p4_drag_tq_ns = [];
        const p4_drag_tq_ms = [];
        const p4_drag_sync_ms = [];
        layerStore.beginTransaction();
        for (let r = 0; r < 20; r++) {
          layerStore.updateParams(wbLayer.id, { ...wbLayer.params, temperature: 5500 + (r % 10) * 150 });
          const tq = await compositor.renderWithTimerQuery(layerStore.getState(), 2048, 1152);
          p4_drag_tq_ns.push(tq.elapsedNs);
          p4_drag_tq_ms.push(tq.durationMs);
          layerStore.updateParams(wbLayer.id, { ...wbLayer.params, temperature: 5500 + ((r + 1) % 10) * 150 });
          const sync = compositor.renderWithSync(layerStore.getState(), 2048, 1152);
          p4_drag_sync_ms.push(sync.durationMs);
        }
        layerStore.commit();

        // GPU Self-Test Run
        const selfTest = await runGpuSelfTest();

        return {
          renderer,
          timerQuerySupported: Boolean(timerExt),
          tests: {
            zeroIdleCalls: { passed: zeroIdleCallsPassed, idleDrawCalls },
            memoryLeak: {
              passed: leakTestPassed,
              texturesBefore,
              texturesAfter100,
              fboBefore,
              fboAfter100,
            },
            contextLoss: { passed: contextLossHandled },
            selfTest: {
              passed: selfTest.passed,
              maxOverallError: selfTest.maxOverallError,
            },
          },
          benchmarks: {
            sceneA: {
              settled: {
                tqNs: calcStats(sceneA_settled_tq_ns),
                tqMs: calcStats(sceneA_settled_tq_ms),
                syncMs: calcStats(sceneA_settled_sync_ms),
              },
              drag: {
                tqNs: calcStats(sceneA_drag_tq_ns),
                tqMs: calcStats(sceneA_drag_tq_ms),
                syncMs: calcStats(sceneA_drag_sync_ms),
              },
            },
            sceneB: {
              settled: {
                tqNs: calcStats(sceneB_settled_tq_ns),
                tqMs: calcStats(sceneB_settled_tq_ms),
                syncMs: calcStats(sceneB_settled_sync_ms),
              },
              drag: {
                tqNs: calcStats(sceneB_drag_tq_ns),
                tqMs: calcStats(sceneB_drag_tq_ms),
                syncMs: calcStats(sceneB_drag_sync_ms),
              },
            },
            fullPhase4: {
              settled: {
                tqNs: calcStats(p4_settled_tq_ns),
                tqMs: calcStats(p4_settled_tq_ms),
                syncMs: calcStats(p4_settled_sync_ms),
              },
              drag: {
                tqNs: calcStats(p4_drag_tq_ns),
                tqMs: calcStats(p4_drag_tq_ms),
                syncMs: calcStats(p4_drag_sync_ms),
              },
            },
          },
        };
      })()
    `);

    console.log('Verifications and Benchmarks complete!');
    fs.writeFileSync('docs/phase4_evidence/phase4_benchmark_results.json', JSON.stringify(results, null, 2));
    console.log('Results written to docs/phase4_evidence/phase4_benchmark_results.json');

    // ========================================================================
    // Capture Visual Evidence Screenshots & Crops
    // ========================================================================
    console.log('Generating visual evidence images and crops...');

    // 1. Mask Export Quality Comparison Crop (Proxy 2048 vs Full Export Resolution)
    console.log('Generating mask export vs proxy comparison crop...');
    const maskCompareBase64 = await client.evaluate(`
      (async () => {
        const { gl, compositor, layerStore } = window.__SENTRY_DEV__;
        layerStore.newProject();

        // Add Solid Color layer with vibrant fill to highlight mask edge
        const colorLayer = layerStore.addEffectLayer('solid_color');
        layerStore.updateParams(colorLayer.id, { color: '#00e5ff' });
        layerStore.setBlendMode(colorLayer.id, 'Normal');
        layerStore.setOpacity(colorLayer.id, 1.0);

        // Create high-detail circular mask with feathered edge
        const dims = compositor.baseDimensions;
        const w = dims.width || 1920;
        const h = dims.height || 1080;
        const maskData = new Uint8Array(w * h);
        const cx = 960;
        const cy = 540;
        const rInner = 200;
        const rOuter = 260;

        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const dist = Math.hypot(x - cx, y - cy);
            if (dist <= rInner) {
              maskData[y * w + x] = 255;
            } else if (dist >= rOuter) {
              maskData[y * w + x] = 0;
            } else {
              const t = (dist - rInner) / (rOuter - rInner);
              maskData[y * w + x] = Math.round((1.0 - t) * 255);
            }
          }
        }

        layerStore.setLayerMask(colorLayer.id, {
          id: 'mask-compare',
          enabled: true,
          inverted: false,
          width: w,
          height: h,
          data: maskData,
        });

        // 1. Render Proxy Target (2048 max edge)
        const proxyTarget = compositor.renderToTarget(layerStore.getState(), 2048, 1152);
        const proxyFbo = proxyTarget.framebuffer;
        const proxyPixels = new Float32Array(2048 * 1152 * 4);
        gl.bindFramebuffer(gl.FRAMEBUFFER, proxyFbo);
        gl.readPixels(0, 0, 2048, 1152, gl.RGBA, gl.FLOAT, proxyPixels);

        // 2. Render Full Export Target (w x h)
        const exportTarget = compositor.renderToTarget(layerStore.getState(), w, h);
        const exportFbo = exportTarget.framebuffer;
        const exportPixels = new Float32Array(w * h * 4);
        gl.bindFramebuffer(gl.FRAMEBUFFER, exportFbo);
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.FLOAT, exportPixels);
        compositor.releaseTarget(proxyTarget);
        compositor.releaseTarget(exportTarget);

        // Crop 256x256 around the feathered boundary (cx + 210, cy)
        const cropSize = 256;
        const cropX = Math.round(cx + 100);
        const cropY = Math.round(cy);

        const outCanvas = document.createElement('canvas');
        outCanvas.width = cropSize * 2 + 10;
        outCanvas.height = cropSize + 40;
        const ctx = outCanvas.getContext('2d');
        ctx.fillStyle = '#0a0d14';
        ctx.fillRect(0, 0, outCanvas.width, outCanvas.height);

        // Helper to draw crop
        function drawCrop(pixels, totalW, totalH, destX, label) {
          const imgData = ctx.createImageData(cropSize, cropSize);
          for (let y = 0; y < cropSize; y++) {
            for (let x = 0; x < cropSize; x++) {
              const srcX = Math.min(totalW - 1, cropX + x);
              const srcY = Math.min(totalH - 1, cropY + y);
              // GL is Y-up, canvas is Y-down
              const glY = totalH - 1 - srcY;
              const srcIdx = (glY * totalW + srcX) * 4;
              const dstIdx = (y * cropSize + x) * 4;

              // Tone map linear float to sRGB byte
              for (let c = 0; c < 3; c++) {
                const lin = pixels[srcIdx + c];
                const srgb = lin <= 0.0031308 ? lin * 12.92 : 1.055 * Math.pow(lin, 1.0 / 2.4) - 0.055;
                imgData.data[dstIdx + c] = Math.max(0, Math.min(255, Math.round(srgb * 255)));
              }
              imgData.data[dstIdx + 3] = 255;
            }
          }
          ctx.putImageData(imgData, destX, 35);
          ctx.fillStyle = '#f1f5f9';
          ctx.font = 'bold 12px monospace';
          ctx.fillText(label, destX + 10, 24);
        }

        // Proxy crop scaled to match region
        drawCrop(proxyPixels, 2048, 1152, 0, 'PROXY RESOLUTION (2048px)');
        drawCrop(exportPixels, w, h, cropSize + 10, 'EXPORT RESOLUTION (FULL 1:1)');

        return outCanvas.toDataURL('image/png').split(',')[1];
      })()
    `);

    fs.writeFileSync('docs/phase4_evidence/mask_export_vs_proxy_comparison.png', Buffer.from(maskCompareBase64, 'base64'));
    fs.writeFileSync(path.join(ARTIFACT_DIR, 'mask_export_vs_proxy_comparison.png'), Buffer.from(maskCompareBase64, 'base64'));

    // 2. White Balance Reference Comparison (Warm 3500K vs Neutral 6500K vs Cool 8500K)
    console.log('Generating white balance reference comparison strip...');
    const wbCompareBase64 = await client.evaluate(`
      (async () => {
        const { gl, compositor, layerStore } = window.__SENTRY_DEV__;
        layerStore.newProject();

        const wbLayer = layerStore.addEffectLayer('white_balance');
        const dims = compositor.baseDimensions;
        const w = 480;
        const h = 270;

        const outCanvas = document.createElement('canvas');
        outCanvas.width = w * 3 + 20;
        outCanvas.height = h + 40;
        const ctx = outCanvas.getContext('2d');
        ctx.fillStyle = '#0a0d14';
        ctx.fillRect(0, 0, outCanvas.width, outCanvas.height);

        const conditions = [
          { temp: 3500, label: 'WARM (3500K, Tint 0)', x: 0 },
          { temp: 6500, label: 'NEUTRAL D65 (6500K Identity)', x: w + 10 },
          { temp: 8500, label: 'COOL (8500K, Tint 0)', x: (w + 10) * 2 },
        ];

        for (const cond of conditions) {
          layerStore.updateParams(wbLayer.id, { temperature: cond.temp, tint: 0 });
          const target = compositor.renderToTarget(layerStore.getState(), w, h);
          const pixels = new Float32Array(w * h * 4);
          gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
          gl.readPixels(0, 0, w, h, gl.RGBA, gl.FLOAT, pixels);
          compositor.releaseTarget(target);

          const imgData = ctx.createImageData(w, h);
          for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
              const glY = h - 1 - y;
              const srcIdx = (glY * w + x) * 4;
              const dstIdx = (y * w + x) * 4;
              for (let c = 0; c < 3; c++) {
                const lin = pixels[srcIdx + c];
                const srgb = lin <= 0.0031308 ? lin * 12.92 : 1.055 * Math.pow(lin, 1.0 / 2.4) - 0.055;
                imgData.data[dstIdx + c] = Math.max(0, Math.min(255, Math.round(srgb * 255)));
              }
              imgData.data[dstIdx + 3] = 255;
            }
          }
          ctx.putImageData(imgData, cond.x, 35);
          ctx.fillStyle = '#f1f5f9';
          ctx.font = 'bold 12px monospace';
          ctx.fillText(cond.label, cond.x + 10, 24);
        }

        return outCanvas.toDataURL('image/png').split(',')[1];
      })()
    `);

    fs.writeFileSync('docs/phase4_evidence/white_balance_comparison.png', Buffer.from(wbCompareBase64, 'base64'));
    fs.writeFileSync(path.join(ARTIFACT_DIR, 'white_balance_comparison.png'), Buffer.from(wbCompareBase64, 'base64'));

    // 3. Curves Reference Comparison (Neutral Linear vs S-Curve Contrast vs High-Key)
    console.log('Generating curves reference comparison strip...');
    const curvesCompareBase64 = await client.evaluate(`
      (async () => {
        const { gl, compositor, layerStore } = window.__SENTRY_DEV__;
        layerStore.newProject();

        const curvesLayer = layerStore.addEffectLayer('curves');
        const dims = compositor.baseDimensions;
        const w = 480;
        const h = 270;

        const outCanvas = document.createElement('canvas');
        outCanvas.width = w * 3 + 20;
        outCanvas.height = h + 40;
        const ctx = outCanvas.getContext('2d');
        ctx.fillStyle = '#0a0d14';
        ctx.fillRect(0, 0, outCanvas.width, outCanvas.height);

        const conditions = [
          {
            label: 'LINEAR (Identity)',
            x: 0,
            params: {
              master: [{ x: 0, y: 0 }, { x: 1, y: 1 }],
              red: [{ x: 0, y: 0 }, { x: 1, y: 1 }],
              green: [{ x: 0, y: 0 }, { x: 1, y: 1 }],
              blue: [{ x: 0, y: 0 }, { x: 1, y: 1 }],
            }
          },
          {
            label: 'S-CURVE (High Contrast Punch)',
            x: w + 10,
            params: {
              master: [{ x: 0, y: 0 }, { x: 0.25, y: 0.12 }, { x: 0.75, y: 0.88 }, { x: 1, y: 1 }],
              red: [{ x: 0, y: 0 }, { x: 1, y: 1 }],
              green: [{ x: 0, y: 0 }, { x: 1, y: 1 }],
              blue: [{ x: 0, y: 0 }, { x: 1, y: 1 }],
            }
          },
          {
            label: 'COLOR CROSS (Warm Shadows / Cool Highlights)',
            x: (w + 10) * 2,
            params: {
              master: [{ x: 0, y: 0 }, { x: 1, y: 1 }],
              red: [{ x: 0, y: 0.08 }, { x: 1, y: 0.95 }],
              green: [{ x: 0, y: 0 }, { x: 1, y: 1 }],
              blue: [{ x: 0, y: 0 }, { x: 1, y: 1.1 }],
            }
          },
        ];

        for (const cond of conditions) {
          layerStore.updateParams(curvesLayer.id, cond.params);
          const target = compositor.renderToTarget(layerStore.getState(), w, h);
          const pixels = new Float32Array(w * h * 4);
          gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
          gl.readPixels(0, 0, w, h, gl.RGBA, gl.FLOAT, pixels);
          compositor.releaseTarget(target);

          const imgData = ctx.createImageData(w, h);
          for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
              const glY = h - 1 - y;
              const srcIdx = (glY * w + x) * 4;
              const dstIdx = (y * w + x) * 4;
              for (let c = 0; c < 3; c++) {
                const lin = pixels[srcIdx + c];
                const srgb = lin <= 0.0031308 ? lin * 12.92 : 1.055 * Math.pow(lin, 1.0 / 2.4) - 0.055;
                imgData.data[dstIdx + c] = Math.max(0, Math.min(255, Math.round(srgb * 255)));
              }
              imgData.data[dstIdx + 3] = 255;
            }
          }
          ctx.putImageData(imgData, cond.x, 35);
          ctx.fillStyle = '#f1f5f9';
          ctx.font = 'bold 12px monospace';
          ctx.fillText(cond.label, cond.x + 10, 24);
        }

        return outCanvas.toDataURL('image/png').split(',')[1];
      })()
    `);

    fs.writeFileSync('docs/phase4_evidence/curves_comparison.png', Buffer.from(curvesCompareBase64, 'base64'));
    fs.writeFileSync(path.join(ARTIFACT_DIR, 'curves_comparison.png'), Buffer.from(curvesCompareBase64, 'base64'));

    // 4. UI Screenshot: Layer Masking In Action
    console.log('Capturing UI screenshot: Layer Masking in action...');
    await client.evaluate(`
      (async () => {
        window.__PAUSE_CANVAS_RAF__ = false;
        const { layerStore, compositor } = window.__SENTRY_DEV__;
        layerStore.newProject();
        const solid = layerStore.addEffectLayer('solid_color');
        layerStore.updateParams(solid.id, { color: '#e11d48' });
        layerStore.setOpacity(solid.id, 0.85);

        const dims = compositor.baseDimensions;
        const w = dims.width || 1920;
        const h = dims.height || 1080;
        const maskData = new Uint8Array(w * h);
        maskData.fill(255);
        // Stamp brush stroke in center
        for (let y = 300; y < 780; y++) {
          for (let x = 600; x < 1320; x++) {
            const d = Math.hypot(x - 960, y - 540);
            if (d < 240) maskData[y * w + x] = 0;
          }
        }
        layerStore.setLayerMask(solid.id, {
          id: 'mask-ui-demo',
          enabled: true,
          inverted: false,
          width: w,
          height: h,
          data: maskData,
        });
        layerStore.setActiveLayer(solid.id);
        layerStore.setEditingMaskLayerId(solid.id);
      })()
    `);
    await delay(600);
    const maskUiScreenshot = await client.captureScreenshot();
    fs.writeFileSync('docs/phase4_evidence/phase4_layer_masking_ui.png', maskUiScreenshot);
    fs.writeFileSync(path.join(ARTIFACT_DIR, 'phase4_layer_masking_ui.png'), maskUiScreenshot);

    // 5. UI Screenshot: Multiple Image Layers
    console.log('Capturing UI screenshot: Multiple Image Layers...');
    await client.evaluate(`
      (async () => {
        const { layerStore } = window.__SENTRY_DEV__;
        layerStore.newProject();
        const img1 = layerStore.addImageLayer('Texture Overlay A');
        layerStore.setBlendMode(img1.id, 'Screen');
        layerStore.setOpacity(img1.id, 0.7);

        const img2 = layerStore.addImageLayer('Texture Overlay B');
        layerStore.setBlendMode(img2.id, 'Overlay');
        layerStore.setOpacity(img2.id, 0.5);

        layerStore.setActiveLayer(img2.id);
      })()
    `);
    await delay(600);
    const multiImageScreenshot = await client.captureScreenshot();
    fs.writeFileSync('docs/phase4_evidence/phase4_multi_image_layers.png', multiImageScreenshot);
    fs.writeFileSync(path.join(ARTIFACT_DIR, 'phase4_multi_image_layers.png'), multiImageScreenshot);

    // 6. UI Screenshot: Procedural Textures & Color Grading
    console.log('Capturing UI screenshot: Procedural Textures & Color Grading...');
    await client.evaluate(`
      (async () => {
        const { layerStore } = window.__SENTRY_DEV__;
        layerStore.newProject();
        layerStore.addEffectLayer('curves');
        layerStore.addEffectLayer('hsl');
        layerStore.addEffectLayer('white_balance');
        layerStore.addEffectLayer('dust_and_scratches');
        layerStore.addEffectLayer('light_leaks');
        const paper = layerStore.addEffectLayer('paper_texture');
        layerStore.setActiveLayer(paper.id);
      })()
    `);
    await delay(600);
    const texturesScreenshot = await client.captureScreenshot();
    fs.writeFileSync('docs/phase4_evidence/phase4_procedural_textures.png', texturesScreenshot);
    fs.writeFileSync(path.join(ARTIFACT_DIR, 'phase4_procedural_textures.png'), texturesScreenshot);

    console.log('All visual evidence successfully captured and saved!');
    client.close();
  } finally {
    browserProc.kill('SIGKILL');
  }
}

main().catch(err => {
  console.error('Error during verification:', err);
  process.exit(1);
});
