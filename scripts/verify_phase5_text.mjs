import { spawn } from 'child_process';
import os from 'os';
import fs from 'fs';
import path from 'path';

const DEBUG_PORT = 9223;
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
  const userDataDir = path.join(os.tmpdir(), `sentry-p5-text-${Date.now()}`);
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
    await client.send('Console.enable');
    client.send('Runtime.addBinding', { name: 'consoleLog' }).catch(() => {});

    // Listen to console events from the browser
    const origOnMessage = client.ws.onmessage;
    client.ws.onmessage = (event) => {
      const msg = JSON.parse(event.data);
      if (msg.method === 'Runtime.consoleAPICalled') {
        const text = msg.params.args.map((a) => a.value || a.description || '').join(' ');
        console.log(`[Browser Console] ${msg.params.type}: ${text}`);
      } else if (msg.method === 'Runtime.exceptionThrown') {
        console.error('[Browser Exception]', JSON.stringify(msg.params.exceptionDetails));
      }
      origOnMessage(event);
    };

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
        const res = await client.send('Runtime.evaluate', {
          expression: 'typeof window.__SENTRY_DEV__ !== "undefined" && window.__SENTRY_DEV__.gl !== null',
          returnByValue: true,
        });
        if (res.result && res.result.value) {
          ready = true;
          break;
        }
      } catch (err) {
        console.log('Evaluate check err:', err.message);
      }
      await delay(300);
    }
    if (!ready) throw new Error('Sentry dev harness not ready');
    console.log('Sentry harness ready.');

    // 1. Run GPU Self-Test in WebGL context
    console.log('Running GPU Self-Test suite in WebGL context...');
    const selfTestReport = await client.evaluate('window.__SENTRY_DEV__.runGpuSelfTest()');
    console.log('GPU Self-Test overall passed:', selfTestReport.passed);
    console.log('Text Atlas Result:', JSON.stringify(selfTestReport.textAtlasResult, null, 2));

    // 2. Load Sample Image
    console.log('Loading baseline sample image...');
    await client.evaluate('window.__SENTRY_DEV__.loadSample()');
    await delay(800);

    // Capture baseline photo screenshot
    const baselineBuf = await client.captureScreenshot();
    fs.writeFileSync(path.join(ARTIFACT_DIR, 'phase5_baseline.png'), baselineBuf);
    console.log('Saved phase5_baseline.png');

    // 3. Render and capture all 8 TEXT effects
    const textEffects = [
      { id: 'ascii', name: 'ASCII Art' },
      { id: 'binary_code', name: 'Binary Code' },
      { id: 'hex_dump', name: 'Hex Dump' },
      { id: 'braille', name: 'Braille' },
      { id: 'emoji', name: 'Emoji Mosaic' },
      { id: 'morse_code', name: 'Morse Code' },
      { id: 'matrix_rain', name: 'Matrix Rain' },
      { id: 'typewriter', name: 'Typewriter' },
    ];

    const effectResults = [];

    for (const eff of textEffects) {
      console.log(`\n=== Testing Effect: ${eff.name} (${eff.id}) ===`);
      // Reset stack to base image layer only
      await client.evaluate(`
        (() => {
          const store = window.__SENTRY_DEV__.layerStore;
          const state = store.getState();
          for (let i = state.layers.length - 1; i >= 1; i--) {
            store.removeLayer(state.layers[i].id);
          }
          store.addEffectLayer('${eff.id}');
        })()
      `);
      await delay(600);

      // Capture screenshot
      const shot = await client.captureScreenshot();
      const filename = `phase5_${eff.id}.png`;
      fs.writeFileSync(path.join(ARTIFACT_DIR, filename), shot);
      console.log(`Captured and saved: ${filename}`);

      // Read diagnostics
      const diag = await client.evaluate(`
        (() => {
          const store = window.__SENTRY_DEV__.layerStore;
          const comp = window.__SENTRY_DEV__.compositor;
          const state = store.getState();
          const activeLayer = state.layers.find((l) => l.id === state.activeLayerId);
          return {
            layerId: activeLayer ? activeLayer.id : null,
            effectId: activeLayer ? activeLayer.effectId : null,
            params: activeLayer ? activeLayer.params : null,
            glCallCount: comp.diagnostics.glCallCount,
            proxyResolution: comp.diagnostics.proxyResolution,
            lastRenderDurationMs: comp.diagnostics.lastRenderDurationMs,
          };
        })()
      `);
      effectResults.push({
        id: eff.id,
        name: eff.name,
        screenshot: filename,
        diagnostics: diag,
      });
      console.log(`Diagnostics for ${eff.name}:`, JSON.stringify(diag, null, 2));
    }

    // 4. Test Live Layer Render Loop Behavior
    console.log('\n=== Testing Live Layer Render Loop Behavior ===');

    // 4a. Static layer (ASCII): should have ZERO GL calls when idle
    console.log('Testing idle zero-GL-calls on static layer (ASCII)...');
    await client.evaluate(`
      (() => {
        const store = window.__SENTRY_DEV__.layerStore;
        const state = store.getState();
        for (let i = state.layers.length - 1; i >= 1; i--) {
          store.removeLayer(state.layers[i].id);
        }
        store.addEffectLayer('ascii');
      })()
    `);
    await delay(300);

    const asciiCallCountStart = await client.evaluate(
      'window.__SENTRY_DEV__.compositor.diagnostics.glCallCount'
    );
    await delay(500);
    const asciiCallCountEnd = await client.evaluate(
      'window.__SENTRY_DEV__.compositor.diagnostics.glCallCount'
    );
    const asciiIdleCalls = asciiCallCountEnd - asciiCallCountStart;
    console.log(`ASCII (Static layer) 500ms GL call diff: ${asciiIdleCalls} (Expected: 0)`);

    // 4b. Live layer (Matrix Rain) visible: should have continuous GL calls (> 0)
    console.log('Testing continuous animation on live layer (Matrix Rain)...');
    await client.evaluate(`
      (() => {
        const store = window.__SENTRY_DEV__.layerStore;
        const state = store.getState();
        for (let i = state.layers.length - 1; i >= 1; i--) {
          store.removeLayer(state.layers[i].id);
        }
        store.addEffectLayer('matrix_rain');
      })()
    `);
    await delay(300);

    const matrixLiveCallsStart = await client.evaluate(
      'window.__SENTRY_DEV__.compositor.diagnostics.glCallCount'
    );
    await delay(500);
    const matrixLiveCallsEnd = await client.evaluate(
      'window.__SENTRY_DEV__.compositor.diagnostics.glCallCount'
    );
    const matrixLiveCalls = matrixLiveCallsEnd - matrixLiveCallsStart;
    console.log(`Matrix Rain (Visible live layer) 500ms GL call diff: ${matrixLiveCalls} (Expected: > 0, continuous)`);

    // 4c. Live layer (Matrix Rain) hidden: should immediately return to ZERO GL calls
    console.log('Testing idle return when Matrix Rain is toggled hidden...');
    await client.evaluate(`
      (() => {
        const store = window.__SENTRY_DEV__.layerStore;
        const state = store.getState();
        const active = state.layers.find((l) => l.id === state.activeLayerId);
        if (active) store.setVisible(active.id, false);
      })()
    `);
    await delay(200);

    const matrixHiddenCallsStart = await client.evaluate(
      'window.__SENTRY_DEV__.compositor.diagnostics.glCallCount'
    );
    await delay(500);
    const matrixHiddenCallsEnd = await client.evaluate(
      'window.__SENTRY_DEV__.compositor.diagnostics.glCallCount'
    );
    const matrixHiddenCalls = matrixHiddenCallsEnd - matrixHiddenCallsStart;
    console.log(`Matrix Rain (Hidden) 500ms GL call diff: ${matrixHiddenCalls} (Expected: 0)`);

    // 4d. Live layer (Typewriter): test visible vs hidden
    console.log('Testing Typewriter live loop...');
    await client.evaluate(`
      (() => {
        const store = window.__SENTRY_DEV__.layerStore;
        const state = store.getState();
        for (let i = state.layers.length - 1; i >= 1; i--) {
          store.removeLayer(state.layers[i].id);
        }
        store.addEffectLayer('typewriter');
      })()
    `);
    await delay(300);

    const typewriterCallsStart = await client.evaluate(
      'window.__SENTRY_DEV__.compositor.diagnostics.glCallCount'
    );
    await delay(500);
    const typewriterCallsEnd = await client.evaluate(
      'window.__SENTRY_DEV__.compositor.diagnostics.glCallCount'
    );
    const typewriterLiveCalls = typewriterCallsEnd - typewriterCallsStart;
    console.log(`Typewriter (Visible live layer) 500ms GL call diff: ${typewriterLiveCalls} (Expected: > 0, continuous)`);

    await client.evaluate(`
      (() => {
        const store = window.__SENTRY_DEV__.layerStore;
        const state = store.getState();
        const active = state.layers.find((l) => l.id === state.activeLayerId);
        if (active) store.setVisible(active.id, false);
      })()
    `);
    await delay(200);

    const typewriterHiddenCallsStart = await client.evaluate(
      'window.__SENTRY_DEV__.compositor.diagnostics.glCallCount'
    );
    await delay(500);
    const typewriterHiddenCallsEnd = await client.evaluate(
      'window.__SENTRY_DEV__.compositor.diagnostics.glCallCount'
    );
    const typewriterHiddenCalls = typewriterHiddenCallsEnd - typewriterHiddenCallsStart;
    console.log(`Typewriter (Hidden) 500ms GL call diff: ${typewriterHiddenCalls} (Expected: 0)`);

    // 5. Test Font Atlas Cache Hits
    console.log('\n=== Testing Font Atlas Caching ===');
    const atlasStats = await client.evaluate('window.__SENTRY_DEV__.fontAtlasManager.getStats()');
    console.log('Font Atlas Manager Stats:', JSON.stringify(atlasStats, null, 2));

    // Save final report JSON
    const report = {
      timestamp: new Date().toISOString(),
      platform: os.platform(),
      selfTest: selfTestReport,
      atlasStats,
      liveLayerVerification: {
        staticLayerIdleDiff: asciiIdleCalls,
        matrixRainVisibleDiff: matrixLiveCalls,
        matrixRainHiddenDiff: matrixHiddenCalls,
        typewriterVisibleDiff: typewriterLiveCalls,
        typewriterHiddenDiff: typewriterHiddenCalls,
        idleZeroVerified: asciiIdleCalls === 0 && matrixHiddenCalls === 0 && typewriterHiddenCalls === 0,
        continuousLoopVerified: matrixLiveCalls > 0 && typewriterLiveCalls > 0,
      },
      effects: effectResults,
      wordCloudDisposition: 'Deferred to Phase 8 remaining one-offs (distinct algorithm from character grid).',
    };

    const reportPath = path.join(ARTIFACT_DIR, 'phase5_verification_report.json');
    fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
    console.log(`\nVerification report saved to: ${reportPath}`);

    client.close();
  } finally {
    browserProc.kill();
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    } catch {}
  }
}

main().catch((err) => {
  console.error('Phase 5 Verification Script Error:', err);
  process.exit(1);
});
