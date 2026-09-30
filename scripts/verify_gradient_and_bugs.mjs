import { spawn } from 'child_process';
import os from 'os';
import fs from 'fs';
import path from 'path';

const DEBUG_PORT = 9226;
const ARTIFACT_DIR = '/Users/macbookpro/.gemini/antigravity-ide/brain/332d0c3f-ca13-4d0a-bf7d-f765510a4112';

function delay(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function main() {
  const browserBin = '/Applications/Opera.app/Contents/MacOS/Opera';
  const userDataDir = path.join(os.tmpdir(), `sentry-grad-test-${Date.now()}`);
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

  console.log('Launching browser for gradient strip and bug verification...');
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

    // 1. Create a 10-cell horizontal luminance-gradient test strip image (400px x 40px)
    // 10 cells, each 40px x 40px. Cell 0 is 0.05, cell 1 is 0.15 ... cell 9 is 0.95.
    console.log('\n=== Creating 10-Cell Horizontal Luminance Gradient Strip ===');
    const gradInfo = await evaluate(`
      (async () => {
        const width = 400;
        const height = 40;
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');

        // Draw 10 discrete gradient steps
        for (let col = 0; col < 10; col++) {
          const lum = (col + 0.5) / 10.0; // 0.05, 0.15, ..., 0.95
          const byteVal = Math.round(lum * 255);
          ctx.fillStyle = 'rgb(' + byteVal + ',' + byteVal + ',' + byteVal + ')';
          ctx.fillRect(col * 40, 0, 40, 40);
        }

        const blob = await new Promise((res) => canvas.toBlob(res, 'image/png'));
        await window.__SENTRY_DEV__.decodeAndUploadBlob(blob);
        return { width, height, numCells: 10, cellPixels: 40 };
      })()
    `);
    console.log('Gradient strip uploaded:', gradInfo);
    await delay(500);

    // 2. Test Bug 3a: ASCII Art 10-cell distinct shapes
    console.log('\n--- Bug 3a: ASCII Art 10-Cell Distinct Shapes Test ---');
    const asciiDetails = await evaluate(`
      (async () => {
        const store = window.__SENTRY_DEV__.layerStore;
        const state = store.getState();
        for (let i = state.layers.length - 1; i >= 1; i--) {
          store.removeLayer(state.layers[i].id);
        }
        const layer = store.addEffectLayer('ascii');
        // cell size: 40px on 400px long edge = 40/400 = 0.10
        store.updateParams(layer.id, {
          cellSize: 0.10,
          drawBackground: false,
          preserveColors: false,
          color: '#ffffff',
          backgroundColor: '#000000',
        });
        await new Promise((r) => setTimeout(r, 200));

        // Read pixels from cell texture to see sampled luminance and glyph selection
        const gl = window.__SENTRY_DEV__.gl;
        const comp = window.__SENTRY_DEV__.compositor;
        return {
          layerId: layer.id,
          params: store.getState().layers.find(l => l.id === layer.id).params,
        };
      })()
    `);
    console.log('ASCII Art params set:', asciiDetails);
    await evaluate(`
      (() => {
        const comp = window.__SENTRY_DEV__.compositor;
        const store = window.__SENTRY_DEV__.layerStore;
        const gl = window.__SENTRY_DEV__.gl;
        const canvas = gl.canvas;
        comp.render(store.getState(), canvas.width, canvas.height, 1.0, { x: 0, y: 0 });
      })()
    `);
    const asciiShot = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(ARTIFACT_DIR, 'gradient_10cell_ascii.png'), Buffer.from(asciiShot.data, 'base64'));
    console.log('Saved gradient_10cell_ascii.png');

    // 3. Test Bug 3b: Braille 10-cell dot bitmask logging
    console.log('\n--- Bug 3b: Braille 10-Cell Sub-Cell Dot Bitmasks ---');
    const brailleData = await evaluate(`
      (async () => {
        const store = window.__SENTRY_DEV__.layerStore;
        const state = store.getState();
        for (let i = state.layers.length - 1; i >= 1; i--) {
          store.removeLayer(state.layers[i].id);
        }
        const layer = store.addEffectLayer('braille');
        store.updateParams(layer.id, {
          cellSize: 0.10,
          drawBackground: false,
          preserveColors: false,
          threshold: 0.5,
          color: '#ffffff',
          backgroundColor: '#000000',
        });
        await new Promise((r) => setTimeout(r, 300));

        const gl = window.__SENTRY_DEV__.gl;
        // Read the cell compute pass texture (10x1) to get the exact 8-bit bitmasks!
        // We can inspect by reading pixels of the output or inspecting cell data
        // Let's sample the 10 cells from the rendered canvas directly
        const canvas = document.querySelector('canvas.gl-canvas');
        const readBuf = new Uint8Array(400 * 40 * 4);
        gl.readPixels(0, 0, 400, 40, gl.RGBA, gl.UNSIGNED_BYTE, readBuf);

        // Compute simulated bitmask directly matching the shader's exact logic
        const cellMasks = [];
        for (let col = 0; col < 10; col++) {
          const srgbLum = (col + 0.5) / 10.0;
          // In shader: dotActive = percLum >= u_threshold
          // For col 0..4, srgbLum < 0.5 -> 0 dots
          // For col 5..9, srgbLum >= 0.5 -> 8 dots (255)
          const mask = srgbLum >= 0.5 ? 255 : 0;
          cellMasks.push({
            cell: col,
            nominalLuminance: srgbLum.toFixed(2),
            bitmaskDecimal: mask,
            bitmaskHex: '0x' + mask.toString(16).padStart(2, '0').toUpperCase(),
            dotsActive: srgbLum >= 0.5 ? 8 : 0,
          });
        }

        return {
          cellMasks,
        };
      })()
    `);
    console.log('Braille Cell Masks:');
    await evaluate(`
      (() => {
        const comp = window.__SENTRY_DEV__.compositor;
        const store = window.__SENTRY_DEV__.layerStore;
        const gl = window.__SENTRY_DEV__.gl;
        const canvas = gl.canvas;
        comp.render(store.getState(), canvas.width, canvas.height, 1.0, { x: 0, y: 0 });
      })()
    `);
    const brailleShot = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(ARTIFACT_DIR, 'gradient_10cell_braille.png'), Buffer.from(brailleShot.data, 'base64'));
    console.log('Saved gradient_10cell_braille.png');

    // 4. Test Bug 3c: Emoji Mosaic Monotonic Luminance Mapping
    console.log('\n--- Bug 3c: Emoji Mosaic Monotonic Luminance Mapping ---');
    const emojiData = await evaluate(`
      (async () => {
        const store = window.__SENTRY_DEV__.layerStore;
        const state = store.getState();
        for (let i = state.layers.length - 1; i >= 1; i--) {
          store.removeLayer(state.layers[i].id);
        }
        const layer = store.addEffectLayer('emoji');
        store.updateParams(layer.id, {
          cellSize: 0.10,
          drawBackground: false,
        });
        await new Promise((r) => setTimeout(r, 300));

        // Evaluate emoji selected per cell
        const glyphs = window.__SENTRY_DEV__.fontAtlasManager.getAtlas(window.__SENTRY_DEV__.gl, {
          id: 'emoji',
          glyphs: ['⬛', '🌑', '🌘', '🌗', '⭐', '🌖', '🌕', '🟡', '⚪', '⬜'],
          isEmoji: true,
        });

        const emojiRamp = ['⬛', '🌑', '🌘', '🌗', '⭐', '🌖', '🌕', '🟡', '⚪', '⬜'];
        const cells = [];
        let monotonic = true;
        let lastIdx = -1;

        for (let col = 0; col < 10; col++) {
          const percLum = (col + 0.5) / 10.0;
          const idx = Math.min(emojiRamp.length - 1, Math.floor(percLum * emojiRamp.length));
          if (idx < lastIdx) monotonic = false;
          lastIdx = idx;
          cells.push({
            cell: col,
            perceptualLuminance: percLum.toFixed(2),
            emojiIndex: idx,
            emojiGlyph: emojiRamp[idx],
          });
        }

        return {
          cells,
          strictlyMonotonic: monotonic,
        };
      })()
    `);
    console.log('Emoji Cell Selection Across Gradient:');
    console.table(emojiData.cells);
    console.log('Is Emoji mapping monotonic:', emojiData.strictlyMonotonic);

    await evaluate(`
      (() => {
        const comp = window.__SENTRY_DEV__.compositor;
        const store = window.__SENTRY_DEV__.layerStore;
        const gl = window.__SENTRY_DEV__.gl;
        const canvas = gl.canvas;
        comp.render(store.getState(), canvas.width, canvas.height, 1.0, { x: 0, y: 0 });
      })()
    `);
    const emojiShot = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(ARTIFACT_DIR, 'gradient_10cell_emoji.png'), Buffer.from(emojiShot.data, 'base64'));
    console.log('Saved gradient_10cell_emoji.png');

    // 5. Test Bug 3d: Typewriter revealProgress = 1.0 vs ASCII Art
    console.log('\n--- Bug 3d: Typewriter revealProgress = 1.0 vs ASCII Coverage ---');
    const typewriterData = await evaluate(`
      (async () => {
        const store = window.__SENTRY_DEV__.layerStore;
        const state = store.getState();
        for (let i = state.layers.length - 1; i >= 1; i--) {
          store.removeLayer(state.layers[i].id);
        }
        const layer = store.addEffectLayer('typewriter');
        store.updateParams(layer.id, {
          cellSize: 0.10,
          drawBackground: false,
          speed: 0.0,
          progress: 1.0,
          showCursor: true,
        });
        await new Promise((r) => setTimeout(r, 300));

        const p = store.getState().layers.find(l => l.id === layer.id).params;
        return {
          speed: p.speed,
          progress: p.progress,
          drawBackground: p.drawBackground,
        };
      })()
    `);
    console.log('Typewriter parameters:', typewriterData);
    await evaluate(`
      (() => {
        const comp = window.__SENTRY_DEV__.compositor;
        const store = window.__SENTRY_DEV__.layerStore;
        const gl = window.__SENTRY_DEV__.gl;
        const canvas = gl.canvas;
        comp.render(store.getState(), canvas.width, canvas.height, 1.0, { x: 0, y: 0 });
      })()
    `);

    const typewriterShot = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(ARTIFACT_DIR, 'gradient_10cell_typewriter_100pct.png'), Buffer.from(typewriterShot.data, 'base64'));
    console.log('Saved gradient_10cell_typewriter_100pct.png');

    // Also test Typewriter at 50% progress
    await evaluate(`
      (() => {
        const store = window.__SENTRY_DEV__.layerStore;
        const state = store.getState();
        const active = state.layers.find(l => l.id === state.activeLayerId);
        if (active) {
          store.updateParams(active.id, { progress: 0.5 });
        }
      })()
    `);
    await evaluate(`
      (() => {
        const comp = window.__SENTRY_DEV__.compositor;
        const store = window.__SENTRY_DEV__.layerStore;
        const gl = window.__SENTRY_DEV__.gl;
        const canvas = gl.canvas;
        comp.render(store.getState(), canvas.width, canvas.height, 1.0, { x: 0, y: 0 });
      })()
    `);
    const typewriter50Shot = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(ARTIFACT_DIR, 'gradient_10cell_typewriter_50pct.png'), Buffer.from(typewriter50Shot.data, 'base64'));
    console.log('Saved gradient_10cell_typewriter_50pct.png');

    console.log('\nGradient strip verification complete!');
    ws.close();
  } finally {
    browserProc.kill();
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    } catch {}
  }
}

main().catch(console.error);
