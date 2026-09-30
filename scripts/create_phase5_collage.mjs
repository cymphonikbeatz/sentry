import { spawn } from 'child_process';
import os from 'os';
import fs from 'fs';
import path from 'path';

const DEBUG_PORT = 9224;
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

  close() {
    if (this.ws) this.ws.close();
  }
}

async function main() {
  const browserBin = '/Applications/Opera.app/Contents/MacOS/Opera';
  const userDataDir = path.join(os.tmpdir(), `sentry-p5-collage-${Date.now()}`);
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

  const browserProc = spawn(browserBin, browserArgs, { stdio: 'ignore' });

  try {
    const wsUrl = await getWsUrl();
    const client = new CdpClient(wsUrl);
    await client.connect();
    await client.send('Page.enable');
    await client.send('Runtime.enable');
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
      } catch {}
      await delay(300);
    }
    if (!ready) throw new Error('Harness not ready');

    await client.evaluate('window.__SENTRY_DEV__.loadSample()');
    await delay(600);

    const effects = [
      { id: 'ascii', label: '1. ASCII Art' },
      { id: 'binary_code', label: '2. Binary Code' },
      { id: 'hex_dump', label: '3. Hex Dump' },
      { id: 'braille', label: '4. Braille (2x4)' },
      { id: 'emoji', label: '5. Emoji Mosaic' },
      { id: 'morse_code', label: '6. Morse Code' },
      { id: 'matrix_rain', label: '7. Matrix Rain (Live)' },
      { id: 'typewriter', label: '8. Typewriter (Live)' },
    ];

    const dataUrls = [];

    for (const eff of effects) {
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
      await delay(400);

      const dataUrl = await client.evaluate(`
        (() => {
          const canvas = document.querySelector('canvas.gl-canvas');
          return canvas.toDataURL('image/png');
        })()
      `);
      dataUrls.push({ label: eff.label, dataUrl });
    }

    // Build collage in browser canvas
    const collageDataUrl = await client.evaluate(`
      (async () => {
        const list = ${JSON.stringify(dataUrls)};
        const cellW = 480;
        const cellH = 270;
        const cols = 4;
        const rows = 2;
        const collage = document.createElement('canvas');
        collage.width = cols * cellW;
        collage.height = rows * cellH;
        const ctx = collage.getContext('2d');

        ctx.fillStyle = '#0b1017';
        ctx.fillRect(0, 0, collage.width, collage.height);

        for (let i = 0; i < list.length; i++) {
          const item = list[i];
          const img = new Image();
          await new Promise((res) => {
            img.onload = res;
            img.src = item.dataUrl;
          });
          const c = i % cols;
          const r = Math.floor(i / cols);
          const x = c * cellW;
          const y = r * cellH;

          // Draw cropped centered thumbnail
          ctx.drawImage(img, 0, 0, img.width, img.height, x + 4, y + 4, cellW - 8, cellH - 8);

          // Card header banner
          ctx.fillStyle = 'rgba(11, 16, 23, 0.85)';
          ctx.fillRect(x + 4, y + 4, cellW - 8, 28);
          ctx.fillStyle = '#38bdf8';
          ctx.font = 'bold 13px system-ui, -apple-system, sans-serif';
          ctx.textBaseline = 'middle';
          ctx.fillText(item.label, x + 14, y + 18);

          // Border
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
          ctx.lineWidth = 1;
          ctx.strokeRect(x + 4, y + 4, cellW - 8, cellH - 8);
        }

        return collage.toDataURL('image/png');
      })()
    `);

    const base64Data = collageDataUrl.replace(/^data:image\/png;base64,/, '');
    const outPath = path.join(ARTIFACT_DIR, 'phase5_text_effects_grid.png');
    fs.writeFileSync(outPath, Buffer.from(base64Data, 'base64'));
    console.log('Saved collage grid to:', outPath);

    client.close();
  } finally {
    browserProc.kill();
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    } catch {}
  }
}

main().catch(console.error);
