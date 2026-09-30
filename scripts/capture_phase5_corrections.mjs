import { spawn } from 'child_process';
import os from 'os';
import fs from 'fs';
import path from 'path';

const DEBUG_PORT = 9227;
const ARTIFACT_DIR = '/Users/macbookpro/.gemini/antigravity-ide/brain/332d0c3f-ca13-4d0a-bf7d-f765510a4112';

function delay(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function main() {
  const browserBin = '/Applications/Opera.app/Contents/MacOS/Opera';
  const userDataDir = path.join(os.tmpdir(), `sentry-corrections-${Date.now()}`);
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

  console.log('Launching browser for Phase 5 corrections evidence capture...');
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

    // Wait for Sentry harness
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
    console.log('Sentry harness ready.');

    // 1. Read real photo real_portrait_photo.jpg and upload to Sentry
    const photoPath = path.resolve('docs/parity/real_portrait_photo.jpg');
    console.log(`Loading real photo from: ${photoPath}`);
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

    // Zoom fit base photo
    await evaluate('window.__SENTRY_DEV__.zoomFit()');
    await delay(300);

    // Capture baseline photo
    const baselineShot = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(ARTIFACT_DIR, 'phase5_correction_baseline.png'), Buffer.from(baselineShot.data, 'base64'));
    console.log('Captured phase5_correction_baseline.png');

    // 2. Define the 8 TEXT effects with params
    const effects = [
      {
        id: 'ascii',
        name: 'ASCII Art',
        params: {
          cellSize: 0.012,
          characterOpacity: 1.0,
          drawBackground: false,
          preserveColors: true,
          color: '#ffffff',
          backgroundColor: '#0b1017',
        },
      },
      {
        id: 'binary_code',
        name: 'Binary Code',
        params: {
          cellSize: 0.012,
          characterOpacity: 1.0,
          drawBackground: false,
          preserveColors: true,
          color: '#00ff66',
          backgroundColor: '#0b1017',
          density: 1.0,
        },
      },
      {
        id: 'hex_dump',
        name: 'Hex Dump',
        params: {
          cellSize: 0.014,
          characterOpacity: 1.0,
          drawBackground: false,
          preserveColors: true,
          color: '#38bdf8',
          backgroundColor: '#0b1017',
        },
      },
      {
        id: 'braille',
        name: 'Braille',
        params: {
          cellSize: 0.012,
          characterOpacity: 1.0,
          drawBackground: false,
          preserveColors: true,
          threshold: 0.5,
          color: '#ffffff',
          backgroundColor: '#0b1017',
        },
      },
      {
        id: 'emoji',
        name: 'Emoji Mosaic',
        params: {
          cellSize: 0.016,
          characterOpacity: 1.0,
          drawBackground: false,
          preserveColors: true,
          backgroundColor: '#0b1017',
        },
      },
      {
        id: 'morse_code',
        name: 'Morse Code',
        params: {
          cellSize: 0.014,
          characterOpacity: 1.0,
          drawBackground: false,
          preserveColors: true,
          color: '#fbbf24',
          backgroundColor: '#0b1017',
        },
      },
      {
        id: 'matrix_rain',
        name: 'Matrix Rain',
        params: {
          cellSize: 0.012,
          characterOpacity: 1.0,
          drawBackground: false,
          preserveColors: false, // classic green phosphor rain
          color: '#00ff66',
          headColor: '#ffffff',
          backgroundColor: '#050a06',
          speed: 1.5,
          tailLength: 14,
        },
      },
      {
        id: 'typewriter',
        name: 'Typewriter',
        params: {
          cellSize: 0.012,
          characterOpacity: 1.0,
          drawBackground: false,
          preserveColors: true,
          color: '#ffffff',
          backgroundColor: '#0b1017',
          speed: 0.0,
          progress: 1.0, // 100% full coverage matching ASCII
          showCursor: true,
        },
      },
    ];

    const captureLog = [];

    for (const eff of effects) {
      console.log(`\n=== Capturing Effect: ${eff.name} (${eff.id}) with drawBackground=false ===`);

      // Reset layer stack to base layer only
      await evaluate(`
        (() => {
          const store = window.__SENTRY_DEV__.layerStore;
          const state = store.getState();
          for (let i = state.layers.length - 1; i >= 1; i--) {
            store.removeLayer(state.layers[i].id);
          }
          const layer = store.addEffectLayer('${eff.id}');
          store.updateParams(layer.id, ${JSON.stringify(eff.params)});
        })()
      `);
      await delay(400);

      // A: Zoomed-out full reconstruction view
      await evaluate(`
        (() => {
          window.__SENTRY_DEV__.zoomFit();
          const comp = window.__SENTRY_DEV__.compositor;
          const store = window.__SENTRY_DEV__.layerStore;
          const gl = window.__SENTRY_DEV__.gl;
          const canvas = gl.canvas;
          comp.render(store.getState(), canvas.width, canvas.height, 1.0, { x: 0, y: 0 });
        })()
      `);
      await delay(350);
      const zoomOutShot = await send('Page.captureScreenshot', { format: 'png' });
      const zoomOutFilename = `phase5_corrected_${eff.id}_zoomout.png`;
      fs.writeFileSync(path.join(ARTIFACT_DIR, zoomOutFilename), Buffer.from(zoomOutShot.data, 'base64'));
      console.log(`Saved ${zoomOutFilename}`);

      // B: Zoomed-in glyph detail crop (3.5x zoom centered on subject face)
      await evaluate(`
        (() => {
          window.__SENTRY_DEV__.applyZoom(3.5, false);
          // Pan slightly towards face center
          window.__SENTRY_DEV__.setPan(0, 40);
          const comp = window.__SENTRY_DEV__.compositor;
          const store = window.__SENTRY_DEV__.layerStore;
          const gl = window.__SENTRY_DEV__.gl;
          const canvas = gl.canvas;
          const dpr = Math.min(window.devicePixelRatio || 1, 2);
          comp.render(store.getState(), canvas.width, canvas.height, 3.5, { x: 0, y: 40 * dpr });
        })()
      `);
      await delay(350);
      const zoomInShot = await send('Page.captureScreenshot', { format: 'png' });
      const zoomInFilename = `phase5_corrected_${eff.id}_zoomin.png`;
      fs.writeFileSync(path.join(ARTIFACT_DIR, zoomInFilename), Buffer.from(zoomInShot.data, 'base64'));
      console.log(`Saved ${zoomInFilename}`);

      // Read diagnostics
      const diag = await evaluate(`
        (() => {
          const store = window.__SENTRY_DEV__.layerStore;
          const comp = window.__SENTRY_DEV__.compositor;
          const state = store.getState();
          const active = state.layers.find(l => l.id === state.activeLayerId);
          return {
            layerId: active ? active.id : null,
            params: active ? active.params : null,
            glCallCount: comp.diagnostics.glCallCount,
            lastRenderDurationMs: comp.diagnostics.lastRenderDurationMs,
          };
        })()
      `);

      captureLog.push({
        id: eff.id,
        name: eff.name,
        zoomOutFile: zoomOutFilename,
        zoomInFile: zoomInFilename,
        diagnostics: diag,
      });
    }

    fs.writeFileSync(
      path.join(ARTIFACT_DIR, 'phase5_corrections_log.json'),
      JSON.stringify(captureLog, null, 2)
    );
    console.log('\nAll 8 effects captured successfully!');

    ws.close();
  } finally {
    browserProc.kill();
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    } catch {}
  }
}

main().catch(console.error);
