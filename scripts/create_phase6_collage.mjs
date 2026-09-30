import { spawn } from 'child_process';
import os from 'os';
import fs from 'fs';
import path from 'path';

const DEBUG_PORT = 9229;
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
  const userDataDir = path.join(os.tmpdir(), `sentry-p6-collage-${Date.now()}`);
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

  console.log('Launching browser for Phase 6 3x3 collage generation...');
  const browserProc = spawn(browserBin, browserArgs, { stdio: 'ignore' });

  try {
    const wsUrl = await getWsUrl();
    const client = new CdpClient(wsUrl);
    await client.connect();
    await client.send('Page.enable');
    await client.send('Runtime.enable');

    let ready = false;
    for (let i = 0; i < 40; i++) {
      try {
        const res = await client.evaluate('typeof window.__SENTRY_DEV__ !== "undefined" && window.__SENTRY_DEV__.gl !== null');
        if (res) {
          ready = true;
          break;
        }
      } catch {}
      await delay(250);
    }
    if (!ready) throw new Error('Harness not ready');

    // Upload photo
    const photoPath = path.resolve('docs/parity/real_portrait_photo.jpg');
    const photoBase64 = fs.readFileSync(photoPath).toString('base64');
    await client.evaluate(`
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
    await client.evaluate('window.__SENTRY_DEV__.zoomFit()');
    await delay(300);

    const effects = [
      { id: 'dithering', label: '1. Ordered Dithering (4x4 Bayer, 1-bit)', params: { matrixSize: '4x4', bitDepth: 1, pixelSize: 2, preserveColors: false, color: '#ffffff', backgroundColor: '#000000' } },
      { id: 'halftone', label: '2. Halftone Print (Variable Radius, 45°)', params: { cellSize: 0.015, angle: 45, dotColor: '#000000', backgroundColor: '#ffffff', preserveColors: false } },
      { id: 'dots', label: '3. Dots Pattern (Fixed Radius, Opacity Modulation)', params: { cellSize: 0.015, radius: 0.75, dotColor: '#ffffff', backgroundColor: '#0b1017', preserveColors: false } },
      { id: 'pixelate', label: '4. Pixelate (Flat Cell-Average Blocks)', params: { cellSize: 0.02 } },
      { id: 'threshold', label: '5. Threshold (Hard B/W Split Cutoff)', params: { threshold: 0.5, color: '#ffffff', backgroundColor: '#000000' } },
      { id: 'stippling', label: '6. Stippling (Ink Clusters + Hash Noise)', params: { cellSize: 0.012, density: 1.2, dotSize: 1.4, jitter: 0.7, dotColor: '#0b1017', backgroundColor: '#f5f0e8' } },
      { id: 'heatmap', label: '7. Heatmap (Thermal FLIR Camera Ramp)', params: { scheme: 'thermal', rangeMin: 0.0, rangeMax: 1.0 } },
      { id: 'risograph', label: '8. Risograph (2-Ink Shift + Paper Grain)', params: { inkColor1: '#ff385c', inkColor2: '#0072ce', paperColor: '#fbf9f5', registrationShift: 4.0, registrationAngle: 35, posterizeLevels: 3, grainIntensity: 0.4 } },
      { id: 'pointillism', label: '9. Pointillism (Impressionist Paint Dabs)', params: { cellSize: 0.014, dotScale: 1.3, jitter: 0.6, canvasColor: '#f8f5ee', density: 1.1 } },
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
          const layer = store.addEffectLayer('${eff.id}');
          store.updateParams(layer.id, ${JSON.stringify(eff.params)});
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

    // Build 3x3 collage in browser canvas
    const collageDataUrl = await client.evaluate(`
      (async () => {
        const list = ${JSON.stringify(dataUrls)};
        const cellW = 540;
        const cellH = 466;
        const cols = 3;
        const rows = 3;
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
          ctx.fillStyle = 'rgba(11, 16, 23, 0.88)';
          ctx.fillRect(x + 4, y + 4, cellW - 8, 30);
          ctx.fillStyle = '#f59e0b';
          ctx.font = 'bold 14px system-ui, -apple-system, sans-serif';
          ctx.textBaseline = 'middle';
          ctx.fillText(item.label, x + 14, y + 19);

          // Border
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
          ctx.lineWidth = 1;
          ctx.strokeRect(x + 4, y + 4, cellW - 8, cellH - 8);
        }

        return collage.toDataURL('image/png');
      })()
    `);

    const base64Data = collageDataUrl.replace(/^data:image\/png;base64,/, '');
    const outPath = path.join(ARTIFACT_DIR, 'phase6_pixel_effects_grid.png');
    fs.writeFileSync(outPath, Buffer.from(base64Data, 'base64'));
    console.log('Saved 3x3 collage grid to:', outPath);

    client.close();
  } finally {
    browserProc.kill();
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    } catch {}
  }
}

main().catch(console.error);
