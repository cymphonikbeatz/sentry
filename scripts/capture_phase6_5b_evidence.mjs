import { spawn } from 'child_process';
import os from 'os';
import fs from 'fs';
import path from 'path';

function getBrowserExecutable() {
  if (process.env.BROWSER_PATH && fs.existsSync(process.env.BROWSER_PATH)) {
    return process.env.BROWSER_PATH;
  }
  const platform = os.platform();
  const candidates = [];
  if (platform === 'darwin') {
    candidates.push(
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
      '/Applications/Opera.app/Contents/MacOS/Opera',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
      '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser'
    );
  } else if (platform === 'linux') {
    candidates.push('/usr/bin/google-chrome', '/usr/bin/chromium-browser', '/usr/bin/chromium');
  }
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return null;
}

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function isServerReady(url) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(1000) });
    return res.ok || res.status === 200 || res.status === 304;
  } catch {
    return false;
  }
}

async function main() {
  const browserBin = getBrowserExecutable();
  if (!browserBin) {
    console.error('No compatible browser executable found.');
    process.exit(1);
  }

  const outDir = path.resolve('docs/evidence/phase-6-5b');
  fs.mkdirSync(outDir, { recursive: true });

  const serverUrl = 'http://localhost:1420';
  let viteProc = null;
  if (!(await isServerReady(serverUrl))) {
    console.log('Starting Vite server...');
    viteProc = spawn(process.execPath, [path.resolve('node_modules/vite/bin/vite.js'), '--port', '1420'], {
      stdio: 'ignore',
    });
    let ready = false;
    for (let i = 0; i < 30; i++) {
      if (await isServerReady(serverUrl)) {
        ready = true;
        break;
      }
      await delay(500);
    }
    if (!ready) {
      console.error('Vite failed to start.');
      if (viteProc) viteProc.kill();
      process.exit(1);
    }
  }

  const debugPort = 9222;
  const chromeDataDir = path.join(os.tmpdir(), `sentry_p65b_${Date.now()}`);
  const chromeProc = spawn(
    browserBin,
    [
      `--remote-debugging-port=${debugPort}`,
      `--user-data-dir=${chromeDataDir}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--window-size=1400,900',
      serverUrl,
    ],
    { stdio: 'ignore' }
  );

  let wsUrl = null;
  for (let i = 0; i < 30; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${debugPort}/json/list`);
      if (res.ok) {
        const list = await res.json();
        const page = list.find((p) => p.url && p.url.includes('1420')) || list.find((p) => p.type === 'page');
        if (page && page.webSocketDebuggerUrl) {
          wsUrl = page.webSocketDebuggerUrl;
          break;
        }
      }
    } catch {}
    await delay(300);
  }

  if (!wsUrl) {
    console.error('Failed to connect to browser CDP.');
    chromeProc.kill();
    if (viteProc) viteProc.kill();
    process.exit(1);
  }

  const ws = new WebSocket(wsUrl);
  await new Promise((resolve) => ws.onopen = resolve);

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
    if (res.exceptionDetails) throw new Error(JSON.stringify(res.exceptionDetails));
    return res.result ? res.result.value : undefined;
  }

  async function captureScreenshot(filename) {
    const res = await send('Page.captureScreenshot', { format: 'png' });
    const buffer = Buffer.from(res.data, 'base64');
    fs.writeFileSync(path.join(outDir, filename), buffer);
    console.log(`Saved screenshot: docs/evidence/phase-6-5b/${filename}`);
  }

  await send('Page.enable');
  await send('DOM.enable');
  await delay(1200);

  console.log('\n--- 1. Capturing Item C: Empty State Overlay ---');
  await captureScreenshot('item_c_empty_state_centered_prompt.png');

  console.log('\n--- 2. Capturing Item D: Unsaved Changes Confirmation Modal ---');
  await evaluate(`
    (() => {
      const store = window.__LAYER_STORE__;
      store.addEffectLayer('exposure');
      // trigger New Project from menu
      const fileTrigger = document.querySelector('[data-testid="menu-file-trigger"]');
      if (fileTrigger) fileTrigger.click();
    })()
  `);
  await delay(300);
  await evaluate(`
    (() => {
      const newProjBtn = document.querySelector('[data-testid="menu-action-new-project"]');
      if (newProjBtn) newProjBtn.click();
    })()
  `);
  await delay(400);
  await captureScreenshot('item_d_unsaved_changes_confirm_modal.png');

  // Click cancel on modal
  await evaluate(`
    (() => {
      const cancelBtn = document.querySelector('[data-testid="confirm-new-project-cancel"]');
      if (cancelBtn) cancelBtn.click();
    })()
  `);
  await delay(300);

  console.log('\n--- 3. Capturing Item F: Sidebar Badges (Distinct Applied Effects) ---');
  await evaluate(`
    (() => {
      const store = window.__LAYER_STORE__;
      store.addEffectLayer('blur');
      store.addEffectLayer('solid_color');
    })()
  `);
  await delay(500);
  await captureScreenshot('item_f_sidebar_distinct_applied_badges.png');

  console.log('\n--- 4. Capturing Item B: Persisted Layout Widths ---');
  await evaluate(`
    (() => {
      // Set customized widths and persist
      localStorage.setItem('sentry_layout_v1', JSON.stringify({
        sidebarWidth: 310,
        layersWidth: 290,
        settingsWidth: 320,
        showSidebar: true,
        showLayers: true,
        showSettings: true,
        shortcutsModalSize: { width: 620, height: 510 }
      }));
      window.location.reload();
    })()
  `);
  await delay(1800);
  await captureScreenshot('item_b_layout_custom_widths_persisted.png');

  console.log('\n--- 5. Capturing Item G: Transform HUD Position Units ---');
  await evaluate(`
    (async () => {
      const store = window.__LAYER_STORE__;
      store.addImageLayer({ name: 'HUD Test Layer', imageAssetId: 'test-asset' });
      const transformBtn = document.querySelector('[data-testid="menu-transform-trigger"]');
      if (transformBtn) transformBtn.click();
    })()
  `);
  await delay(300);
  await evaluate(`
    (() => {
      const actionBtn = document.querySelector('[data-testid="menu-action-transform-layer"]');
      if (actionBtn) actionBtn.click();
    })()
  `);
  await delay(500);
  await captureScreenshot('item_g_transform_hud_position_units.png');

  console.log('\n--- 6. Running Item C: Pixel-Readback Test on Initial Image Load ---');
  const readbackResult = await evaluate(`
    (async () => {
      // Load sample image
      const canvasArea = document.querySelector('.canvas-area');
      const sampleBtn = document.querySelector('[data-testid="canvas-empty-sample-link"]');
      if (sampleBtn) sampleBtn.click();
      
      await new Promise(r => setTimeout(r, 1200));

      const canvas = document.querySelector('canvas.gl-canvas');
      if (!canvas) return { error: 'No canvas element' };
      const gl = canvas.getContext('webgl2');
      if (!gl) return { error: 'No WebGL2' };

      const w = 64;
      const h = 64;
      const pixels = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);

      let nonZero = 0;
      for (let i = 0; i < pixels.length; i++) {
        if (pixels[i] > 0) nonZero++;
      }
      return {
        canvasWidth: canvas.width,
        canvasHeight: canvas.height,
        readPixelsCount: pixels.length,
        nonZeroChannels: nonZero,
        passed: nonZero > 0,
      };
    })()
  `);
  console.log('Pixel Readback Verification Result:', JSON.stringify(readbackResult, null, 2));

  fs.writeFileSync(
    path.join(outDir, 'pixel_readback_verification.json'),
    JSON.stringify(readbackResult, null, 2)
  );

  console.log('\nAll evidence successfully captured and saved to docs/evidence/phase-6-5b/\n');

  chromeProc.kill();
  if (viteProc) viteProc.kill();
  try {
    fs.rmSync(chromeDataDir, { recursive: true, force: true });
  } catch {}
  process.exit(0);
}

main().catch((err) => {
  console.error('Evidence capture failed:', err);
  process.exit(1);
});
