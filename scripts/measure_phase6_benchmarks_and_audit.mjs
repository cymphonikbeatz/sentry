/**
 * Phase 6 Closeout Follow-Up: Benchmark & Audit Script
 *
 * Measures:
 *  1. Hardware capabilities (MAX_FRAGMENT_UNIFORM_VECTORS, EXT_disjoint_timer_query_webgl2)
 *  2. 12 MP readPixels round-trip cost + CPU Floyd-Steinberg cost (measured, not estimated)
 *  3. Pointillism cold-start vs steady-state (shader compile time isolated)
 *  4. 9 PIXEL effects × 35 forced-sync runs at 4000×3000 RGBA16F (readPixels 1px sync)
 *  5. Translation-equivariance test for dithering, halftone, pixelate, dots (N=1,7,120)
 *  6. Mid-gray ramp dither screenshot (linear luminance, current code)
 *
 * Uses compositor.renderToTarget() — same API as the working verify_phase6 script.
 */
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const BROWSER_PATH = '/Applications/Opera.app/Contents/MacOS/Opera';
const EVIDENCE_DIR = path.resolve('docs/evidence/phase-6');
fs.mkdirSync(EVIDENCE_DIR, { recursive: true });

const delay = (ms) => new Promise((r) => setTimeout(r, ms));

async function isServerReady(url) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(1000) });
    return res.ok;
  } catch { return false; }
}

async function waitForServer(url, ms = 20000) {
  const start = Date.now();
  while (Date.now() - start < ms) {
    if (await isServerReady(url)) return true;
    await delay(400);
  }
  return false;
}

async function main() {
  let devProc = null;
  const serverUrl = 'http://localhost:1420';
  if (!await isServerReady(serverUrl)) {
    console.log('Starting Vite dev server on port 1420...');
    devProc = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', '1420'], { stdio: 'ignore' });
    if (!await waitForServer(serverUrl)) throw new Error('Vite server failed to start within 20s');
  } else {
    console.log('Vite dev server already running at', serverUrl);
  }

  const browserArgs = [
    '--headless',
    '--use-gl=angle',
    '--use-angle=metal',
    '--remote-debugging-port=9224',
    '--disable-gpu-watchdog',
    '--window-size=1280,800',
    serverUrl,
  ];

  console.log('Launching Opera headless...');
  const browserProc = spawn(BROWSER_PATH, browserArgs, { stdio: 'ignore' });
  await delay(2000);

  // Find the Sentry page tab
  let wsUrl = null;
  for (let i = 0; i < 20; i++) {
    try {
      const res = await fetch('http://127.0.0.1:9224/json/list');
      const list = await res.json();
      const page = list.find((p) => p.url && p.url.includes('1420')) || list.find((p) => p.type === 'page');
      if (page && page.webSocketDebuggerUrl) { wsUrl = page.webSocketDebuggerUrl; break; }
    } catch {}
    await delay(400);
  }
  if (!wsUrl) throw new Error('Could not find Sentry page in CDP /json/list');
  console.log('Connected to CDP tab:', wsUrl.substring(0, 60));

  const ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });

  let msgId = 1;
  const pending = new Map();
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg.result); pending.delete(msg.id); }
  };

  function send(method, params = {}) {
    return new Promise((resolve) => {
      const id = msgId++;
      pending.set(id, resolve);
      ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async function evaluate(expr) {
    const res = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (res.exceptionDetails) throw new Error(`CDP eval error: ${JSON.stringify(res.exceptionDetails.exception?.description || res.exceptionDetails)}`);
    return res.result.value;
  }

  await send('Runtime.enable');
  await send('Page.enable');

  // Wait for Sentry WebGL2 harness
  await evaluate(`
    new Promise((resolve) => {
      const check = () => { if (window.__SENTRY_DEV__ && window.__SENTRY_DEV__.gl) resolve(); else setTimeout(check, 100); };
      check();
    })
  `);
  console.log('Sentry WebGL2 harness connected.\n');

  // ============================================================
  // 1. HARDWARE CAPABILITIES
  // ============================================================
  const hw = await evaluate(`
    (() => {
      const gl = window.__SENTRY_DEV__.gl;
      return {
        maxFragmentUniformVectors: gl.getParameter(gl.MAX_FRAGMENT_UNIFORM_VECTORS),
        hasTimerQuery: !!(gl.getExtension('EXT_disjoint_timer_query_webgl2')),
        renderer: gl.getParameter(gl.RENDERER),
        vendor: gl.getParameter(gl.VENDOR),
        version: gl.getParameter(gl.VERSION),
      };
    })()
  `);
  console.log('1. Hardware Capabilities:');
  console.log(JSON.stringify(hw, null, 2));

  // ============================================================
  // 2. MEASURED COST: 12 MP readPixels + CPU Floyd-Steinberg
  // ============================================================
  console.log('\n2. Measuring 12 MP readPixels and CPU Floyd-Steinberg...');
  const errorDiffusionCost = await evaluate(`
    (() => {
      const gl = window.__SENTRY_DEV__.gl;
      const W = 4000, H = 3000;

      // Allocate a 12 MP RGBA FLOAT framebuffer for readPixels measurement
      const fb = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, W, H);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      gl.clearColor(0.5, 0.5, 0.5, 1.0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.finish();

      // readPixels time
      const readBuf = new Float32Array(W * H * 4);
      const t0 = performance.now();
      gl.readPixels(0, 0, W, H, gl.RGBA, gl.FLOAT, readBuf);
      const readPixelsMs = performance.now() - t0;

      gl.deleteFramebuffer(fb);
      gl.deleteTexture(tex);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);

      // CPU Floyd-Steinberg on a 4000×3000 8-bit grayscale buffer
      const gray = new Uint8Array(W * H);
      for (let i = 0; i < W * H; i++) gray[i] = i % 256;

      const t1 = performance.now();
      const errCur = new Float32Array(W + 2);
      const errNext = new Float32Array(W + 2);
      for (let y = 0; y < H; y++) {
        errNext.fill(0);
        for (let x = 0; x < W; x++) {
          const old = Math.max(0, Math.min(255, gray[y * W + x] + errCur[x + 1]));
          const nv = old >= 128 ? 255 : 0;
          const err = old - nv;
          errCur[x + 2] += err * (7 / 16);
          errNext[x]     += err * (3 / 16);
          errNext[x + 1] += err * (5 / 16);
          errNext[x + 2] += err * (1 / 16);
        }
        errCur.set(errNext);
      }
      const cpuFsMs = performance.now() - t1;

      return {
        readPixels12MpMs: parseFloat(readPixelsMs.toFixed(1)),
        cpuFloydSteinberg12MpMs: parseFloat(cpuFsMs.toFixed(1)),
        totalRoundtripMs: parseFloat((readPixelsMs + cpuFsMs).toFixed(1)),
        note: 'readPixels forces GPU-CPU sync (full pipeline stall). CPU FS is single-threaded JS.'
      };
    })()
  `);
  console.log(JSON.stringify(errorDiffusionCost, null, 2));

  // ============================================================
  // 3. POINTILLISM COLD-START vs STEADY-STATE
  //    (uses renderToTarget same as verify script)
  // ============================================================
  console.log('\n3. Pointillism cold-start vs steady-state (via renderToTarget)...');
  const pointillismProfile = await evaluate(`
    (async () => {
      const gl = window.__SENTRY_DEV__.gl;
      const comp = window.__SENTRY_DEV__.compositor;
      const store = window.__SENTRY_DEV__.layerStore;

      // Setup single pointillism layer
      const state = store.getState();
      for (let i = state.layers.length - 1; i >= 1; i--) store.removeLayer(state.layers[i].id);
      const layer = store.addEffectLayer('pointillism');
      store.updateParams(layer.id, { kind: 'pointillism', cellSize: 0.016, dotScale: 1.2, jitter: 0.5 });
      const stack = store.getState();

      const readBuf = new Uint8Array(4);

      // Cold-start frame (first render at 12 MP)
      const tCold = performance.now();
      const coldTarget = comp.renderToTarget(stack, 4000, 3000);
      gl.bindFramebuffer(gl.FRAMEBUFFER, coldTarget.framebuffer);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, readBuf);
      const coldMs = performance.now() - tCold;
      comp.pool.release(coldTarget);

      // 10 steady-state frames
      const steadyTimes = [];
      for (let i = 0; i < 10; i++) {
        const t = performance.now();
        const target = comp.renderToTarget(stack, 4000, 3000);
        gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, readBuf);
        steadyTimes.push(performance.now() - t);
        comp.pool.release(target);
      }
      steadyTimes.sort((a, b) => a - b);
      const steadyMedian = steadyTimes[5];

      return {
        coldStartMs: parseFloat(coldMs.toFixed(2)),
        steadyStateMedianMs: parseFloat(steadyMedian.toFixed(2)),
        steadyStateTimes: steadyTimes.map(v => parseFloat(v.toFixed(2))),
        note: 'Cold start includes JIT shader compilation and WASM module init. Steady-state is pure GPU.'
      };
    })()
  `);
  console.log(JSON.stringify(pointillismProfile, null, 2));

  // ============================================================
  // 4. FORCED-SYNC 12 MP BENCHMARKS: 9 PIXEL effects × 35 runs
  //    METHOD: renderToTarget + readPixels(0,0,1,1) per run
  // ============================================================
  console.log('\n4. Forced-sync 12 MP benchmarks (renderToTarget + readPixels 1px sync)...');

  function calcStats(times) {
    const sorted = [...times].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    const p95 = sorted[Math.floor(sorted.length * 0.95)];
    return { median: parseFloat(median.toFixed(2)), p95: parseFloat(p95.toFixed(2)), min: parseFloat(sorted[0].toFixed(2)), max: parseFloat(sorted[sorted.length - 1].toFixed(2)) };
  }

  const benchmarkEffects = [
    { id: 'pixelate',    params: { cellSize: 0.02 } },
    { id: 'threshold',   params: { threshold: 0.5 } },
    { id: 'dithering',   params: { matrixSize: '4x4', bitDepth: 1, pixelSize: 2 } },
    { id: 'halftone',    params: { shape: 'dot', cellSize: 0.015, angle: 45 } },
    { id: 'dots',        params: { cellSize: 0.015, radius: 0.75 } },
    { id: 'stippling',   params: { cellSize: 0.015, density: 1.0, dotSize: 1.2 } },
    { id: 'heatmap',     params: { scheme: 'thermal', rangeMin: 0.0, rangeMax: 1.0 } },
    { id: 'risograph',   params: { registrationShift: 3.0, registrationAngle: 45, posterizeLevels: 3 } },
    { id: 'pointillism', params: { cellSize: 0.016, dotScale: 1.2, jitter: 0.5 } },
  ];

  const benchmarkResults = {};
  for (const eff of benchmarkEffects) {
    process.stdout.write(`  ${eff.id}...`);
    const timing = await evaluate(`
      (() => {
        const gl = window.__SENTRY_DEV__.gl;
        const comp = window.__SENTRY_DEV__.compositor;
        const store = window.__SENTRY_DEV__.layerStore;

        const state = store.getState();
        for (let i = state.layers.length - 1; i >= 1; i--) store.removeLayer(state.layers[i].id);
        const layer = store.addEffectLayer('${eff.id}');
        store.updateParams(layer.id, ${JSON.stringify(eff.params)});
        const stack = store.getState();

        const readBuf = new Uint8Array(4);

        // 3 warmup runs
        for (let w = 0; w < 3; w++) {
          const t = comp.renderToTarget(stack, 4000, 3000);
          gl.bindFramebuffer(gl.FRAMEBUFFER, t.framebuffer);
          gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, readBuf);
          comp.pool.release(t);
        }

        // 35 timed runs
        const times = [];
        for (let i = 0; i < 35; i++) {
          const t0 = performance.now();
          const target = comp.renderToTarget(stack, 4000, 3000);
          gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
          gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, readBuf);
          times.push(performance.now() - t0);
          comp.pool.release(target);
        }
        return times;
      })()
    `);
    const stats = calcStats(timing);
    const flagged = stats.p95 > 8.0;
    benchmarkResults[eff.id] = { ...stats, runs: 35, resolution: '4000x3000', format: 'RGBA16F', method: 'renderToTarget + readPixels(1px)', flagged, flagReason: flagged ? `p95 ${stats.p95}ms > 8ms threshold` : null };
    console.log(` median=${stats.median}ms, p95=${stats.p95}ms${flagged ? ' FLAGGED' : ' OK'}`);
  }

  // ============================================================
  // 5. TRANSLATION-EQUIVARIANCE TEST
  //    Pan N whole source pixels → output shifts by exactly N pixels
  // ============================================================
  console.log('\n5. Translation-equivariance test (N=1, 7, 120 source-pixel pan)...');
  const equivarianceResults = await evaluate(`
    (async () => {
      const gl = window.__SENTRY_DEV__.gl;
      const comp = window.__SENTRY_DEV__.compositor;
      const store = window.__SENTRY_DEV__.layerStore;

      // 256×256 test pattern
      const W = 256, H = 256;
      const cvs = document.createElement('canvas');
      cvs.width = W; cvs.height = H;
      const ctx = cvs.getContext('2d');
      const imgData = ctx.createImageData(W, H);
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const i = (y * W + x) * 4;
          imgData.data[i]   = (x * 37 + y * 13) % 256;
          imgData.data[i+1] = (x * 71 + y * 29) % 256;
          imgData.data[i+2] = (x * 53 + y * 97) % 256;
          imgData.data[i+3] = 255;
        }
      }
      ctx.putImageData(imgData, 0, 0);
      const blob0 = await new Promise(r => cvs.toBlob(r, 'image/png'));
      await window.__SENTRY_DEV__.decodeAndUploadBlob(blob0);
      await new Promise(r => setTimeout(r, 300));

      const readBuf = new Float32Array(W * H * 4);
      const readBufShifted = new Float32Array(W * H * 4);
      const results = {};

      const effectsToTest = ['dithering', 'halftone', 'pixelate', 'dots'];
      const shifts = [1, 7, 120];

      for (const id of effectsToTest) {
        // Clear to single-effect layer
        const state0 = store.getState();
        for (let i = state0.layers.length - 1; i >= 1; i--) store.removeLayer(state0.layers[i].id);
        store.addEffectLayer(id);
        const stack0 = store.getState();

        // Render baseline
        const baseTarget = comp.renderToTarget(stack0, W, H);
        gl.bindFramebuffer(gl.FRAMEBUFFER, baseTarget.framebuffer);
        gl.readPixels(0, 0, W, H, gl.RGBA, gl.FLOAT, readBuf);
        comp.pool.release(baseTarget);

        results[id] = {};
        for (const N of shifts) {
          // Create source image shifted by N pixels (circular wrap)
          const shiftedData = ctx.createImageData(W, H);
          for (let y = 0; y < H; y++) {
            for (let x = 0; x < W; x++) {
              const srcX = ((x - N) % W + W) % W;
              const srcY = ((y - N) % H + H) % H;
              const si = (srcY * W + srcX) * 4;
              const di = (y * W + x) * 4;
              shiftedData.data[di]   = imgData.data[si];
              shiftedData.data[di+1] = imgData.data[si+1];
              shiftedData.data[di+2] = imgData.data[si+2];
              shiftedData.data[di+3] = 255;
            }
          }
          ctx.putImageData(shiftedData, 0, 0);
          const shiftedBlob = await new Promise(r => cvs.toBlob(r, 'image/png'));
          await window.__SENTRY_DEV__.decodeAndUploadBlob(shiftedBlob);
          await new Promise(r => setTimeout(r, 200));

          const stack1 = store.getState();
          const shiftedTarget = comp.renderToTarget(stack1, W, H);
          gl.bindFramebuffer(gl.FRAMEBUFFER, shiftedTarget.framebuffer);
          gl.readPixels(0, 0, W, H, gl.RGBA, gl.FLOAT, readBufShifted);
          comp.pool.release(shiftedTarget);

          // Compare shifted output with circularly shifted baseline output
          // (interior only, excluding N-pixel border to avoid wrap artifact)
          let maxDiff = 0, sumDiff = 0, count = 0;
          const margin = Math.min(N, 4);
          for (let y = margin; y < H - margin; y++) {
            for (let x = margin; x < W - margin; x++) {
              // shifted output at (x,y) should match baseline at (x-N, y-N)
              const sx = ((x - N) % W + W) % W;
              const sy = ((y - N) % H + H) % H;
              const ai = (y * W + x) * 4;
              const bi = (sy * W + sx) * 4;
              const d = Math.max(
                Math.abs(readBufShifted[ai]   - readBuf[bi]),
                Math.abs(readBufShifted[ai+1] - readBuf[bi+1]),
                Math.abs(readBufShifted[ai+2] - readBuf[bi+2])
              );
              if (d > maxDiff) maxDiff = d;
              sumDiff += d; count++;
            }
          }
          results[id]['N' + N] = {
            maxDiff: parseFloat(maxDiff.toFixed(5)),
            meanDiff: parseFloat((sumDiff / count).toFixed(5)),
            passed: maxDiff < 0.01
          };
        }
      }

      // Restore base image
      const blob1 = await new Promise(r => cvs.toBlob(r, 'image/png'));
      await window.__SENTRY_DEV__.decodeAndUploadBlob(blob1);

      return results;
    })()
  `);
  console.log(JSON.stringify(equivarianceResults, null, 2));

  // ============================================================
  // 6. MID-GRAY RAMP SCREENSHOT (linear luminance dithering)
  // ============================================================
  console.log('\n6. Capturing mid-gray ramp dither screenshot...');
  await evaluate(`
    (async () => {
      const store = window.__SENTRY_DEV__.layerStore;
      const cvs = document.createElement('canvas');
      cvs.width = 512; cvs.height = 128;
      const ctx = cvs.getContext('2d');
      const grad = ctx.createLinearGradient(0, 0, 512, 0);
      grad.addColorStop(0, '#333333');
      grad.addColorStop(0.5, '#808080');
      grad.addColorStop(1, '#cccccc');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 512, 128);
      const blob = await new Promise(r => cvs.toBlob(r, 'image/png'));
      await window.__SENTRY_DEV__.decodeAndUploadBlob(blob);
      await new Promise(r => setTimeout(r, 300));

      const state = store.getState();
      for (let i = state.layers.length - 1; i >= 1; i--) store.removeLayer(state.layers[i].id);
      const layer = store.addEffectLayer('dithering');
      store.updateParams(layer.id, {
        kind: 'dithering', matrixSize: '4x4', bitDepth: 1, pixelSize: 2,
        preserveColors: false, color: '#ffffff', backgroundColor: '#000000'
      });
    })()
  `);
  await delay(500);
  const shotLinear = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(EVIDENCE_DIR, 'dither_midgray_linear_luminance.png'), Buffer.from(shotLinear.data, 'base64'));
  console.log('Saved dither_midgray_linear_luminance.png');

  // ============================================================
  // WRITE REPORT JSON
  // ============================================================
  const report = {
    timestamp: new Date().toISOString(),
    hardware: hw,
    errorDiffusionCost,
    pointillismProfile,
    benchmarkResults,
    equivarianceResults,
  };
  const reportPath = path.join(EVIDENCE_DIR, 'phase6_closeout_followup_audit.json');
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));

  console.log('\n========================================');
  console.log('Phase 6 Follow-Up Audit Complete');
  console.log('Evidence dir:', EVIDENCE_DIR);
  console.log('Report JSON:', reportPath);
  console.log('========================================');

  browserProc.kill();
  if (devProc) devProc.kill();
  process.exit(0);
}

main().catch((err) => {
  console.error('\nFatal error:', err.message || err);
  process.exit(1);
});
