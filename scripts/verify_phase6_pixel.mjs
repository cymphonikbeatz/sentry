import { spawn } from 'child_process';
import os from 'os';
import fs from 'fs';
import path from 'path';

const DEBUG_PORT = 9228;
const ARTIFACT_DIR = '/Users/macbookpro/.gemini/antigravity-ide/brain/332d0c3f-ca13-4d0a-bf7d-f765510a4112';

function delay(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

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

async function main() {
  const browserBin = '/Applications/Opera.app/Contents/MacOS/Opera';
  const userDataDir = path.join(os.tmpdir(), `sentry-p6-pixel-${Date.now()}`);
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
    'http://localhost:1420/',
  ];

  console.log('Launching headless browser with ANGLE Metal for Phase 6 verification...');
  const browserProc = spawn(browserBin, browserArgs, { stdio: 'ignore' });

  try {
    let wsUrl = null;
    for (let i = 0; i < 40; i++) {
      try {
        const res = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`);
        if (res.ok) {
          const list = await res.json();
          const page = list.find((p) => p.url && p.url.includes('1420')) || list.find((p) => p.type === 'page');
          if (page && page.webSocketDebuggerUrl) {
            wsUrl = page.webSocketDebuggerUrl;
            break;
          }
        }
      } catch {}
      await delay(250);
    }

    if (!wsUrl) throw new Error('Could not find remote debugging websocket URL');

    const ws = new WebSocket(wsUrl);
    await new Promise((resolve, reject) => {
      ws.onopen = resolve;
      ws.onerror = reject;
    });

    let msgId = 1;
    function send(method, params = {}) {
      const id = msgId++;
      return new Promise((resolve, reject) => {
        const handler = (evt) => {
          const msg = JSON.parse(evt.data);
          if (msg.id === id) {
            ws.removeEventListener('message', handler);
            if (msg.error) reject(new Error(msg.error.message));
            else resolve(msg.result);
          }
        };
        ws.addEventListener('message', handler);
        ws.send(JSON.stringify({ id, method, params }));
      });
    }

    async function evaluate(expr) {
      const res = await send('Runtime.evaluate', {
        expression: `window.__evalPromise__ = (${expr}); window.__evalPromise__`,
        returnByValue: true,
        awaitPromise: true,
      });
      if (res.exceptionDetails) {
        throw new Error(`CDP Eval Error: ${JSON.stringify(res.exceptionDetails)}`);
      }
      return res.result ? res.result.value : undefined;
    }

    // Wait for Sentry dev harness
    let ready = false;
    for (let i = 0; i < 40; i++) {
      try {
        const res = await evaluate('typeof window.__SENTRY_DEV__ !== "undefined" && window.__SENTRY_DEV__.gl !== null');
        if (res) {
          ready = true;
          break;
        }
      } catch {}
      await delay(250);
    }
    if (!ready) throw new Error('Sentry dev harness not ready');
    console.log('Sentry harness connected.');

    // ====================================================================
    // STEP 1: GPU Self-Test Execution
    // ====================================================================
    console.log('\n--- STEP 1: Running GPU Self-Test in WebGL2 Environment ---');
    const selfTestReport = await evaluate('window.__SENTRY_DEV__.runGpuSelfTest()');
    console.log('Self-test overall passed:', selfTestReport.passed);
    console.log('Threshold test passed:', selfTestReport.thresholdResult?.passed, 'maxError:', (selfTestReport.thresholdResult?.maxError * 255).toFixed(4));
    console.log('Pixelate test passed:', selfTestReport.pixelateResult?.passed, 'maxError:', (selfTestReport.pixelateResult?.maxError * 255).toFixed(4));

    // ====================================================================
    // STEP 2: Load Sample Image & Baseline Screenshot
    // ====================================================================
    console.log('\n--- STEP 2: Loading Baseline Photo ---');
    const photoPath = path.resolve('docs/parity/real_portrait_photo.jpg');
    const photoBase64 = fs.readFileSync(photoPath).toString('base64');
    await evaluate(`
      (async () => {
        const base64 = "${photoBase64}";
        const bin = atob(base64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const blob = new Blob([bytes], { type: 'image/jpeg' });
        await window.__SENTRY_DEV__.decodeAndUploadBlob(blob);
      })()
    `);
    await delay(600);
    await evaluate('window.__SENTRY_DEV__.zoomFit()');
    await delay(300);

    const baselineShot = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(ARTIFACT_DIR, 'phase6_baseline.png'), Buffer.from(baselineShot.data, 'base64'));
    console.log('Saved phase6_baseline.png');

    // ====================================================================
    // STEP 3: Render and Capture All 9 PIXEL Effects
    // ====================================================================
    console.log('\n--- STEP 3: Rendering & Capturing 9 PIXEL Effects ---');
    const pixelEffects = [
      {
        id: 'dithering',
        name: 'Ordered Dithering',
        params: {
          matrixSize: '4x4',
          bitDepth: 1,
          pixelSize: 2,
          preserveColors: false,
          color: '#ffffff',
          backgroundColor: '#000000',
        },
      },
      {
        id: 'halftone',
        name: 'Halftone Print',
        params: {
          cellSize: 0.015,
          angle: 45,
          dotColor: '#000000',
          backgroundColor: '#ffffff',
          preserveColors: false,
          cmykMode: false,
        },
      },
      {
        id: 'dots',
        name: 'Dots Pattern',
        params: {
          cellSize: 0.015,
          radius: 0.75,
          dotColor: '#ffffff',
          backgroundColor: '#0b1017',
          preserveColors: false,
          invert: false,
        },
      },
      {
        id: 'pixelate',
        name: 'Pixelate',
        params: {
          cellSize: 0.02,
        },
      },
      {
        id: 'threshold',
        name: 'Threshold (Hard B/W)',
        params: {
          threshold: 0.5,
          color: '#ffffff',
          backgroundColor: '#000000',
          invert: false,
        },
      },
      {
        id: 'stippling',
        name: 'Stippling',
        params: {
          cellSize: 0.012,
          density: 1.2,
          dotSize: 1.4,
          jitter: 0.7,
          dotColor: '#0b1017',
          backgroundColor: '#f5f0e8',
          invert: false,
        },
      },
      {
        id: 'heatmap',
        name: 'Heatmap',
        params: {
          scheme: 'thermal',
          rangeMin: 0.0,
          rangeMax: 1.0,
          invert: false,
        },
      },
      {
        id: 'risograph',
        name: 'Risograph',
        params: {
          inkColor1: '#ff385c',
          inkColor2: '#0072ce',
          paperColor: '#fbf9f5',
          registrationShift: 4.0,
          registrationAngle: 35,
          posterizeLevels: 3,
          grainIntensity: 0.4,
        },
      },
      {
        id: 'pointillism',
        name: 'Pointillism',
        params: {
          cellSize: 0.014,
          dotScale: 1.3,
          jitter: 0.6,
          canvasColor: '#f8f5ee',
          density: 1.1,
        },
      },
    ];

    const capturedEffects = [];

    for (const eff of pixelEffects) {
      console.log(`Rendering ${eff.name} (${eff.id})...`);
      await evaluate(`
        (() => {
          const store = window.__SENTRY_DEV__.layerStore;
          const state = store.getState();
          // Remove any effect layers above base layer
          for (let i = state.layers.length - 1; i >= 1; i--) {
            store.removeLayer(state.layers[i].id);
          }
          const layer = store.addEffectLayer('${eff.id}');
          store.updateParams(layer.id, ${JSON.stringify(eff.params)});
        })()
      `);
      await delay(500);

      const shot = await send('Page.captureScreenshot', { format: 'png' });
      const filename = `phase6_${eff.id}.png`;
      fs.writeFileSync(path.join(ARTIFACT_DIR, filename), Buffer.from(shot.data, 'base64'));
      console.log(`Saved ${filename}`);

      const diag = await evaluate(`
        (() => {
          const comp = window.__SENTRY_DEV__.compositor;
          return {
            proxyResolution: comp.diagnostics.proxyResolution,
            glCallCount: comp.diagnostics.glCallCount,
            lastRenderDurationMs: comp.diagnostics.lastRenderDurationMs,
            activeTexturesCount: comp.diagnostics.activeTexturesCount,
            activeFboCount: comp.diagnostics.activeFboCount,
          };
        })()
      `);
      capturedEffects.push({
        id: eff.id,
        name: eff.name,
        filename,
        diagnostics: diag,
      });
    }

    // ====================================================================
    // STEP 4: Idle = Zero GL Calls Test
    // ====================================================================
    console.log('\n--- STEP 4: Idle Zero GL Calls Test (5000ms measurement) ---');
    // Ensure static effect is active (e.g. Pixelate)
    await evaluate(`
      (() => {
        const store = window.__SENTRY_DEV__.layerStore;
        const state = store.getState();
        for (let i = state.layers.length - 1; i >= 1; i--) {
          store.removeLayer(state.layers[i].id);
        }
        store.addEffectLayer('pixelate');
      })()
    `);
    await delay(300);

    const idleCallCountStart = await evaluate('window.__SENTRY_DEV__.compositor.diagnostics.glCallCount');
    await delay(3000);
    const idleCallCountEnd = await evaluate('window.__SENTRY_DEV__.compositor.diagnostics.glCallCount');
    const idleDiff = idleCallCountEnd - idleCallCountStart;
    console.log(`Idle 3000ms GL call difference: ${idleDiff} (Expected: 0)`);
    const idleZeroPassed = idleDiff === 0;

    // ====================================================================
    // STEP 5: 100 Add/Remove Cycles Stress Test (Leak Prevention)
    // ====================================================================
    console.log('\n--- STEP 5: 100 Add/Remove Cycles Stress Test ---');
    const cycleReport = await evaluate(`
      (() => {
        const store = window.__SENTRY_DEV__.layerStore;
        const comp = window.__SENTRY_DEV__.compositor;
        // Warm up with 1 cycle
        const w1 = store.addEffectLayer('halftone');
        comp.render(store.getState());
        store.removeLayer(w1.id);
        comp.render(store.getState());

        const beforeDiag = comp.diagnostics;
        const texturesBefore = beforeDiag.activeTexturesCount;
        const fboBefore = beforeDiag.activeFboCount;

        for (let i = 0; i < 100; i++) {
          const l1 = store.addEffectLayer('halftone');
          const l2 = store.addEffectLayer('dithering');
          comp.render(store.getState());
          store.removeLayer(l1.id);
          store.removeLayer(l2.id);
        }

        comp.render(store.getState());
        const afterDiag = comp.diagnostics;
        const texturesAfter = afterDiag.activeTexturesCount;
        const fboAfter = afterDiag.activeFboCount;

        return {
          texturesBefore,
          texturesAfter,
          fboBefore,
          fboAfter,
          leakFree: texturesBefore === texturesAfter && fboBefore === fboAfter,
        };
      })()
    `);
    console.log('100 Cycles Report:', JSON.stringify(cycleReport, null, 2));

    // ====================================================================
    // STEP 6: Context-Loss Recovery Test
    // ====================================================================
    console.log('\n--- STEP 6: Context Loss Recovery Test ---');
    const contextLossReport = await evaluate(`
      (async () => {
        const store = window.__SENTRY_DEV__.layerStore;
        const comp = window.__SENTRY_DEV__.compositor;
        const gl = window.__SENTRY_DEV__.gl;
        const loseExt = gl.getExtension('WEBGL_lose_context');
        if (!loseExt) return { supported: false, recovered: false };

        loseExt.loseContext();
        const isLost = gl.isContextLost();
        await new Promise(r => setTimeout(r, 200));
        loseExt.restoreContext();
        await new Promise(r => setTimeout(r, 500));

        let recovered = false;
        try {
          comp.render(store.getState());
          recovered = true;
        } catch (e) {
          recovered = false;
        }

        return { supported: true, wasLost: isLost, recovered };
      })()
    `);
    console.log('Context Loss Recovery Report:', JSON.stringify(contextLossReport, null, 2));

    // ====================================================================
    // STEP 7: Full Stack Timing Benchmark (Phase 3 + Phase 4 + PIXEL effect)
    // ====================================================================
    console.log('\n--- STEP 7: Full Stack Timing Benchmark at 2048px Proxy ---');
    // Setup stack:
    // Base image
    // Phase 3: split_tone, bloom, grain
    // Phase 4: curves, hsl
    // Phase 6: halftone (or dithering)
    await evaluate(`
      (() => {
        const store = window.__SENTRY_DEV__.layerStore;
        const state = store.getState();
        for (let i = state.layers.length - 1; i >= 1; i--) {
          store.removeLayer(state.layers[i].id);
        }
        store.addEffectLayer('split_tone');
        store.addEffectLayer('bloom');
        store.addEffectLayer('grain');
        store.addEffectLayer('curves');
        store.addEffectLayer('hsl');
        store.addEffectLayer('halftone');
      })()
    `);
    await delay(400);

    const timingResults = await evaluate(`
      (async () => {
        const comp = window.__SENTRY_DEV__.compositor;
        const store = window.__SENTRY_DEV__.layerStore;
        const state = store.getState();

        // Warm up query
        await comp.renderWithTimerQuery(state, 2048, 1152);

        const tqMs = [];
        const tqNs = [];
        const syncMs = [];

        for (let r = 0; r < 20; r++) {
          const tq = await comp.renderWithTimerQuery(state, 2048, 1152);
          tqMs.push(tq.durationMs);
          tqNs.push(tq.elapsedNs);
          const sync = comp.renderWithSync(state, 2048, 1152);
          syncMs.push(sync.durationMs);
        }

        return { tqMs, tqNs, syncMs };
      })()
    `);

    const tqStats = calcStats(timingResults.tqMs);
    const syncStats = calcStats(timingResults.syncMs);
    console.log('Timer Query Duration (ms):', JSON.stringify(tqStats, null, 2));
    console.log('Sync Duration (ms):', JSON.stringify(syncStats, null, 2));

    // Final Report Assembly
    const finalReport = {
      timestamp: new Date().toISOString(),
      platform: os.platform(),
      selfTest: selfTestReport,
      baselineImage: 'phase6_baseline.png',
      effects: capturedEffects,
      idleZeroCalls: {
        measuredDiff: idleDiff,
        passed: idleZeroPassed,
      },
      cycleTest: cycleReport,
      contextLoss: contextLossReport,
      fullStackBenchmark: {
        stackDescription: 'Base Image + Split Tone + Bloom + Grain + Curves + HSL + Halftone (Phase 3 + Phase 4 + PIXEL)',
        resolution: '2048x1152',
        runs: 20,
        timerQueryStatsMs: tqStats,
        syncStatsMs: syncStats,
      },
    };

    const reportPath = path.join(ARTIFACT_DIR, 'phase6_verification_report.json');
    fs.writeFileSync(reportPath, JSON.stringify(finalReport, null, 2));
    console.log(`\nAll tests completed! Report written to ${reportPath}`);

    ws.close();
  } finally {
    browserProc.kill();
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    } catch {}
  }
}

main().catch((err) => {
  console.error('Phase 6 Verification Script Error:', err);
  process.exit(1);
});
