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

async function main() {
  const browserBin = '/Applications/Opera.app/Contents/MacOS/Opera';
  const userDataDir = path.join(os.tmpdir(), `sentry-tq-inv-${Date.now()}`);
  const browserArgs = [
    '--headless=new',
    `--remote-debugging-port=${DEBUG_PORT}`,
    '--enable-webgl',
    '--no-first-run',
    '--no-default-browser-check',
    `--user-data-dir=${userDataDir}`,
    '--use-gl=angle',
    '--use-angle=metal',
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
    await delay(600);

    console.log('Running 20-run Timer Query and Drag Cost Investigation...\n');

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

        // Helper to reset to single background layer
        function resetStack() {
          while (layerStore.getState().layers.length > 1) {
            const l = layerStore.getState().layers[1];
            layerStore.removeLayer(l.id);
          }
        }

        // --------------------------------------------------------------------
        // Condition 1 & 2: Scene A (Phase 2 stack: 8 Exposure / Solid Color layers)
        // --------------------------------------------------------------------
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
        const midLayerA = sceneALayers[3]; // Layer 3 (active during drag)
        const topLayerA = sceneALayers[sceneALayers.length - 1];

        // Warm up and verify settled state with active layer set
        layerStore.setActiveLayer(topLayerA.id);
        await compositor.renderWithTimerQuery(layerStore.getState(), 2048, 1152);

        // --- Condition 1: Scene A Settled (20 runs) ---
        const sceneA_settled_tq_ns = [];
        const sceneA_settled_tq_ms = [];
        const sceneA_settled_sync_ms = [];
        let sceneA_settled_diag = null;

        for (let r = 0; r < 20; r++) {
          // Timer query run
          const tqRes = await compositor.renderWithTimerQuery(layerStore.getState(), 2048, 1152);
          sceneA_settled_tq_ns.push(tqRes.elapsedNs);
          sceneA_settled_tq_ms.push(tqRes.durationMs);

          // Sync run
          const syncRes = compositor.renderWithSync(layerStore.getState(), 2048, 1152);
          sceneA_settled_sync_ms.push(syncRes.durationMs);

          if (r === 0) {
            sceneA_settled_diag = {
              activeLayerId: layerStore.getState().activeLayerId,
              prefixCacheHit: tqRes.prefixCacheHit,
              renderedLayerIds: tqRes.renderedLayerIds,
              skippedLayerIds: tqRes.skippedLayerIds,
            };
          }
        }

        // --- Condition 2: Scene A Drag (20 runs) ---
        // During drag, the layer being edited is active:
        layerStore.setActiveLayer(midLayerA.id);
        // Prime prefix cache for layers below Layer 3 (0..2)
        await compositor.renderWithTimerQuery(layerStore.getState(), 2048, 1152);

        const sceneA_drag_tq_ns = [];
        const sceneA_drag_tq_ms = [];
        const sceneA_drag_sync_ms = [];
        let sceneA_drag_diag = null;

        layerStore.beginTransaction();
        for (let r = 0; r < 20; r++) {
          // Drag interaction: update parameter
          layerStore.updateParams(midLayerA.id, { kind: 'exposure', ev: -1.0 + (r % 10) * 0.2 });

          // Timer query run
          const tqRes = await compositor.renderWithTimerQuery(layerStore.getState(), 2048, 1152);
          sceneA_drag_tq_ns.push(tqRes.elapsedNs);
          sceneA_drag_tq_ms.push(tqRes.durationMs);

          // Sync run with parameter tweak
          layerStore.updateParams(midLayerA.id, { kind: 'exposure', ev: -1.0 + ((r + 1) % 10) * 0.2 });
          const syncRes = compositor.renderWithSync(layerStore.getState(), 2048, 1152);
          sceneA_drag_sync_ms.push(syncRes.durationMs);

          if (r === 0) {
            sceneA_drag_diag = {
              activeLayerId: layerStore.getState().activeLayerId,
              prefixCacheHit: tqRes.prefixCacheHit,
              renderedLayerIds: tqRes.renderedLayerIds,
              skippedLayerIds: tqRes.skippedLayerIds,
            };
          }
        }
        layerStore.commit();

        // --------------------------------------------------------------------
        // Condition 3 & 4: Scene B (Full Halation stack: 7 effects + secondary image layer)
        // --------------------------------------------------------------------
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

        // Warm up settled
        layerStore.setActiveLayer(topLayerB.id);
        await compositor.renderWithTimerQuery(layerStore.getState(), 2048, 1152);

        // --- Condition 3: Scene B Settled (20 runs) ---
        const sceneB_settled_tq_ns = [];
        const sceneB_settled_tq_ms = [];
        const sceneB_settled_sync_ms = [];
        let sceneB_settled_diag = null;

        for (let r = 0; r < 20; r++) {
          const tqRes = await compositor.renderWithTimerQuery(layerStore.getState(), 2048, 1152);
          sceneB_settled_tq_ns.push(tqRes.elapsedNs);
          sceneB_settled_tq_ms.push(tqRes.durationMs);

          const syncRes = compositor.renderWithSync(layerStore.getState(), 2048, 1152);
          sceneB_settled_sync_ms.push(syncRes.durationMs);

          if (r === 0) {
            sceneB_settled_diag = {
              activeLayerId: layerStore.getState().activeLayerId,
              prefixCacheHit: tqRes.prefixCacheHit,
              renderedLayerIds: tqRes.renderedLayerIds,
              skippedLayerIds: tqRes.skippedLayerIds,
            };
          }
        }

        // --- Condition 4: Scene B Drag (20 runs) ---
        layerStore.setActiveLayer(bloomLayer.id);
        await compositor.renderWithTimerQuery(layerStore.getState(), 2048, 1152);

        const sceneB_drag_tq_ns = [];
        const sceneB_drag_tq_ms = [];
        const sceneB_drag_sync_ms = [];
        let sceneB_drag_diag = null;

        layerStore.beginTransaction();
        for (let r = 0; r < 20; r++) {
          layerStore.updateParams(bloomLayer.id, {
            ...bloomLayer.params,
            strength: 0.2 + (r % 10) * 0.05,
          });

          const tqRes = await compositor.renderWithTimerQuery(layerStore.getState(), 2048, 1152);
          sceneB_drag_tq_ns.push(tqRes.elapsedNs);
          sceneB_drag_tq_ms.push(tqRes.durationMs);

          layerStore.updateParams(bloomLayer.id, {
            ...bloomLayer.params,
            strength: 0.2 + ((r + 1) % 10) * 0.05,
          });
          const syncRes = compositor.renderWithSync(layerStore.getState(), 2048, 1152);
          sceneB_drag_sync_ms.push(syncRes.durationMs);

          if (r === 0) {
            sceneB_drag_diag = {
              activeLayerId: layerStore.getState().activeLayerId,
              prefixCacheHit: tqRes.prefixCacheHit,
              renderedLayerIds: tqRes.renderedLayerIds,
              skippedLayerIds: tqRes.skippedLayerIds,
            };
          }
        }
        layerStore.commit();

        // --------------------------------------------------------------------
        // Self-Test Raw Unrounded Max Error
        // --------------------------------------------------------------------
        const selfTestReport = await runGpuSelfTest();

        return {
          renderer,
          timerQuerySupported: Boolean(timerExt),
          selfTestReport: {
            passed: selfTestReport.passed,
            maxOverallErrorRaw: selfTestReport.maxOverallError,
            tolerance: selfTestReport.tolerance,
            results: selfTestReport.results.map(r => ({
              blendMode: r.blendMode,
              maxErrorRaw: r.maxError,
              passed: r.passed,
              sampleCount: r.sampleCount,
            })),
            splitToneResult: {
              passed: selfTestReport.splitToneResult.passed,
              maxErrorRaw: selfTestReport.splitToneResult.maxError,
            },
            determinismResult: selfTestReport.determinismResult,
          },
          sceneA: {
            layers: sceneALayers.map((l, i) => ({ index: i, id: l.id, type: l.type, effectId: l.effectId })),
            settled: {
              diagnostics: sceneA_settled_diag,
              timerQueryNs: sceneA_settled_tq_ns,
              timerQueryMs: sceneA_settled_tq_ms,
              timerQueryStatsNs: calcStats(sceneA_settled_tq_ns),
              timerQueryStatsMs: calcStats(sceneA_settled_tq_ms),
              syncMs: sceneA_settled_sync_ms,
              syncStatsMs: calcStats(sceneA_settled_sync_ms),
            },
            drag: {
              diagnostics: sceneA_drag_diag,
              timerQueryNs: sceneA_drag_tq_ns,
              timerQueryMs: sceneA_drag_tq_ms,
              timerQueryStatsNs: calcStats(sceneA_drag_tq_ns),
              timerQueryStatsMs: calcStats(sceneA_drag_tq_ms),
              syncMs: sceneA_drag_sync_ms,
              syncStatsMs: calcStats(sceneA_drag_sync_ms),
            },
          },
          sceneB: {
            layers: sceneBLayers.map((l, i) => ({ index: i, id: l.id, type: l.type, effectId: l.effectId })),
            settled: {
              diagnostics: sceneB_settled_diag,
              timerQueryNs: sceneB_settled_tq_ns,
              timerQueryMs: sceneB_settled_tq_ms,
              timerQueryStatsNs: calcStats(sceneB_settled_tq_ns),
              timerQueryStatsMs: calcStats(sceneB_settled_tq_ms),
              syncMs: sceneB_settled_sync_ms,
              syncStatsMs: calcStats(sceneB_settled_sync_ms),
            },
            drag: {
              diagnostics: sceneB_drag_diag,
              timerQueryNs: sceneB_drag_tq_ns,
              timerQueryMs: sceneB_drag_tq_ms,
              timerQueryStatsNs: calcStats(sceneB_drag_tq_ns),
              timerQueryStatsMs: calcStats(sceneB_drag_tq_ms),
              syncMs: sceneB_drag_sync_ms,
              syncStatsMs: calcStats(sceneB_drag_sync_ms),
            },
          },
        };
      })()
    `);

    console.log('Benchmark execution complete!');
    fs.writeFileSync('scripts/investigation_results.json', JSON.stringify(results, null, 2));
    console.log('Results written to scripts/investigation_results.json');
    client.close();
  } finally {
    browserProc.kill('SIGKILL');
  }
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
