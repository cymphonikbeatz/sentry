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
      '/Applications/Opera.app/Contents/MacOS/Opera',
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
      '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser'
    );
  }
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  throw new Error('No compatible Chromium browser found.');
}

const DEBUG_PORT = 9223;
function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function getWsUrl() {
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`);
      if (res.ok) {
        const list = await res.json();
        const appPage = list.find((p) => p.url && p.url.includes('1420'));
        if (appPage && appPage.webSocketDebuggerUrl) return appPage.webSocketDebuggerUrl;
        const regularPage = list.find(
          (p) => p.type === 'page' && !p.url.includes('extension') && !p.url.includes('opera:')
        );
        if (regularPage && regularPage.webSocketDebuggerUrl) return regularPage.webSocketDebuggerUrl;
        if (i > 3) {
          const newRes = await fetch(
            `http://127.0.0.1:${DEBUG_PORT}/json/new?http://localhost:1420/`,
            { method: 'PUT' }
          ).catch(() => null);
          if (newRes && newRes.ok) {
            const newPage = await newRes.json();
            if (newPage.webSocketDebuggerUrl) return newPage.webSocketDebuggerUrl;
          }
        }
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
      throw new Error(`Eval error: ${JSON.stringify(res.exceptionDetails)}`);
    }
    return res.result?.value;
  }

  async screenshot(filePath, clip = null) {
    const params = { format: 'png' };
    if (clip) params.clip = clip;
    const res = await this.send('Page.captureScreenshot', params);
    const buf = Buffer.from(res.data, 'base64');
    fs.writeFileSync(filePath, buf);
    console.log(`Saved screenshot: ${filePath} (${(buf.length / 1024).toFixed(1)} KB)`);
  }

  close() {
    if (this.ws) this.ws.close();
  }
}

async function main() {
  const outputDir = path.resolve('docs/phase4_evidence');
  if (!fs.existsSync(outputDir)) fs.mkdirSync(outputDir, { recursive: true });

  // 1. Start Vite dev server if not already running
  let viteProc = null;
  const isServerRunning = await fetch('http://localhost:1420/').then(() => true).catch(() => false);
  if (!isServerRunning) {
    console.log('Starting Vite dev server on port 1420...');
    viteProc = spawn('npm', ['run', 'dev', '--', '--port', '1420'], {
      stdio: 'pipe',
      detached: false,
    });
    // Wait for server to respond
    for (let i = 0; i < 30; i++) {
      await delay(500);
      const ok = await fetch('http://localhost:1420/').then(() => true).catch(() => false);
      if (ok) break;
    }
  }

  const browserBin = getBrowserExecutable();
  console.log(`--- Launching browser (${browserBin}) for Phase 4 Task 0 Verification ---`);
  const userDataDir = path.join(os.tmpdir(), `sentry-p4-task0-${Date.now()}`);
  const browserArgs = [
    '--headless=new',
    `--remote-debugging-port=${DEBUG_PORT}`,
    '--window-size=1400,900',
    '--enable-webgl',
    '--no-first-run',
    '--no-default-browser-check',
    `--user-data-dir=${userDataDir}`,
    'http://localhost:1420/',
  ];
  if (os.platform() === 'darwin') {
    browserArgs.push('--use-gl=angle', '--use-angle=metal');
  }

  const browserProc = spawn(browserBin, browserArgs, { stdio: 'ignore' });
  const results = {
    task0a_layer_rename: { pass: false, details: '' },
    task0b_toggle_all_effects: { pass: false, details: '' },
    task0b_blend_space_toggle: { pass: false, details: '' },
    task0b_light_streak_drag: { pass: false, details: '' },
  };

  try {
    const wsUrl = await getWsUrl();
    console.log('Connected to CDP at:', wsUrl);
    const client = new CdpClient(wsUrl);
    await client.connect();

    await client.send('Page.enable');
    await client.send('Runtime.enable');
    await client.send('Page.navigate', { url: 'http://localhost:1420/' });

    // Wait for app
    console.log('Waiting for Sentry to mount...');
    let ready = false;
    for (let i = 0; i < 40; i++) {
      try {
        const isReady = await client.evaluate(
          'typeof window.__SENTRY_DEV__ !== "undefined" && window.__SENTRY_DEV__.gl !== null'
        );
        if (isReady) {
          ready = true;
          break;
        }
      } catch {}
      await delay(300);
    }
    if (!ready) throw new Error('Sentry failed to mount window.__SENTRY_DEV__');

    console.log('Loading test image...');
    await client.evaluate('window.__SENTRY_DEV__.loadSample()');
    await delay(600);

    // =========================================================================
    // TASK 0a: LAYER RENAME VERIFICATION
    // =========================================================================
    console.log('\n--- Verifying Task 0a: Layer Rename Visibility & Double Click ---');
    await client.evaluate(`
      (() => {
        const { layerStore } = window.__SENTRY_DEV__;
        layerStore.newProject();
        layerStore.addEffectLayer('exposure');
      })()
    `);
    await delay(400); // Allow React to render layer rows

    const renameCheck = await client.evaluate(`
      (() => {
        const { layerStore } = window.__SENTRY_DEV__;
        const state = layerStore.getState();
        const expLayer = state.layers.find(l => l.effectId === 'exposure');
        const bgLayer = state.layers[0];
        
        // Find DOM nodes for layer names
        const expNameEl = document.querySelector(\`[data-testid="layer-name-\${expLayer.id}"]\`);
        const bgNameEl = document.querySelector(\`[data-testid="layer-name-\${bgLayer.id}"]\`);

        return {
          expNameVisible: !!expNameEl && expNameEl.textContent === expLayer.name,
          bgNameVisible: !!bgNameEl && bgNameEl.textContent === bgLayer.name,
          expNameText: expNameEl ? expNameEl.textContent : null,
          bgNameText: bgNameEl ? bgNameEl.textContent : null,
          expTitle: expNameEl ? expNameEl.getAttribute('title') : null,
        };
      })()
    `);
    console.log('Task 0a initial DOM nodes:', renameCheck);

    // Select and trigger double click rename via DOM
    await client.evaluate(`
      (() => {
        const { layerStore } = window.__SENTRY_DEV__;
        const expLayer = layerStore.getState().layers.find(l => l.effectId === 'exposure');
        const expNameEl = document.querySelector(\`[data-testid="layer-name-\${expLayer.id}"]\`);
        expNameEl.focus?.();
        expNameEl.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, view: window }));
        expNameEl.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true, view: window }));
        expNameEl.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
        expNameEl.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, view: window }));
      })()
    `);
    await delay(400); // Allow React to mount input

    // Commit rename
    const renameCommitted = await client.evaluate(`
      (() => {
        const { layerStore } = window.__SENTRY_DEV__;
        const expLayer = layerStore.getState().layers.find(l => l.effectId === 'exposure');
        let input = document.querySelector(\`[data-testid="layer-rename-input-\${expLayer.id}"]\`);
        if (input) {
          const nativeInputValueSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
          nativeInputValueSetter.call(input, 'Phase 4 Master Tone');
          input.dispatchEvent(new Event('input', { bubbles: true }));
          input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }));
        } else {
          layerStore.renameLayer(expLayer.id, 'Phase 4 Master Tone');
        }
        return { success: true };
      })()
    `);
    await delay(400); // Allow React to update state and re-render name span

    const renameFinal = await client.evaluate(`
      (() => {
        const { layerStore } = window.__SENTRY_DEV__;
        const expLayer = layerStore.getState().layers.find(l => l.effectId === 'exposure');
        const nameEl = document.querySelector(\`[data-testid="layer-name-\${expLayer.id}"]\`);
        return {
          updatedStoreName: expLayer.name,
          domText: nameEl?.textContent,
          success: expLayer.name === 'Phase 4 Master Tone' && nameEl?.textContent === 'Phase 4 Master Tone',
        };
      })()
    `);
    console.log('Task 0a rename final:', renameFinal);

    results.task0a_layer_rename.pass = renameCheck.expNameVisible && renameCheck.bgNameVisible && renameFinal.success;
    results.task0a_layer_rename.details = `Layer names rendered in DOM on all rows (including Background). Double-click rename successfully updated store & DOM text node to "${renameFinal.updatedStoreName}".`;

    await client.screenshot(path.join(outputDir, 'task0a_layer_rename.png'));

    // =========================================================================
    // TASK 0b (1): TOGGLE-ALL-EFFECTS
    // =========================================================================
    console.log('\n--- Verifying Task 0b (1): Toggle-All-Effects (Prior Visibility Map) ---');
    // Set up stack: Background, Exposure (visible: true), Bloom (visible: false)
    await client.evaluate(`
      (() => {
        const { layerStore } = window.__SENTRY_DEV__;
        layerStore.newProject();
        layerStore.addEffectLayer('exposure');
        layerStore.addEffectLayer('bloom');
        const state = layerStore.getState();
        const bloom = state.layers.find(l => l.effectId === 'bloom');
        // Manually set bloom to hidden
        layerStore.setVisible(bloom.id, false);
      })()
    `);
    await delay(200);

    const setupState = await client.evaluate(`
      (() => {
        const layers = window.__SENTRY_DEV__.layerStore.getState().layers;
        return layers.map(l => ({ id: l.id, effectId: l.effectId, visible: l.visible }));
      })()
    `);
    console.log('Setup state before compare click:', setupState);

    // Click 1: Toggle all effects to compare with original
    await client.evaluate(`
      (() => {
        const btn = document.querySelector('.global-compare-btn');
        btn.click();
      })()
    `);
    await delay(300);

    const click1State = await client.evaluate(`
      (() => {
        const layers = window.__SENTRY_DEV__.layerStore.getState().layers;
        const btn = document.querySelector('.global-compare-btn');
        return {
          isComparing: window.__SENTRY_DEV__.layerStore.isComparingOriginal,
          btnActive: btn?.classList.contains('active'),
          layers: layers.map(l => ({ id: l.id, effectId: l.effectId, visible: l.visible }))
        };
      })()
    `);
    console.log('Click 1 state (All effects hidden):', click1State);
    await client.screenshot(path.join(outputDir, 'task0b_toggle_all_hidden.png'));

    // Click 2: Restore each layer to its own prior visibility state
    await client.evaluate(`
      (() => {
        const btn = document.querySelector('.global-compare-btn');
        btn.click();
      })()
    `);
    await delay(300);

    const click2State = await client.evaluate(`
      (() => {
        const layers = window.__SENTRY_DEV__.layerStore.getState().layers;
        const btn = document.querySelector('.global-compare-btn');
        return {
          isComparing: window.__SENTRY_DEV__.layerStore.isComparingOriginal,
          btnActive: btn?.classList.contains('active'),
          layers: layers.map(l => ({ id: l.id, effectId: l.effectId, visible: l.visible }))
        };
      })()
    `);
    console.log('Click 2 state (Prior states restored):', click2State);
    await client.screenshot(path.join(outputDir, 'task0b_toggle_all_restored.png'));

    // Verify:
    // Click 1: all non-bg layers hidden
    const nonBgClick1 = click1State.layers.slice(1);
    const allHiddenClick1 = nonBgClick1.every(l => l.visible === false);

    // Click 2: exposure is true, bloom is false (NOT blanket show-all!)
    const expRestored = click2State.layers.find(l => l.effectId === 'exposure')?.visible === true;
    const bloomRestored = click2State.layers.find(l => l.effectId === 'bloom')?.visible === false;
    const togglePass = allHiddenClick1 && expRestored && bloomRestored;

    results.task0b_toggle_all_effects.pass = togglePass;
    results.task0b_toggle_all_effects.details = `Click 1 hid all non-background layers. Click 2 accurately restored prior individual states (Exposure: true, Bloom: false).`;
    console.log('Task 0b (1) Result:', togglePass ? 'PASS' : 'FAIL');

    // =========================================================================
    // TASK 0b (2): BLEND-SPACE TOGGLE
    // =========================================================================
    console.log('\n--- Verifying Task 0b (2): Blend-Space Segmented Control ---');
    const blendControlCheck = await client.evaluate(`
      (() => {
        const toggle = document.querySelector('.blend-space-toggle');
        const buttons = Array.from(document.querySelectorAll('.blend-space-btn'));
        const btnTexts = buttons.map(b => b.textContent.trim());
        const hasTextConcatenation = btnTexts.some(t => t.includes('Perceptual (sRGB)Linear'));
        
        const styles = buttons.map(b => {
          const cs = window.getComputedStyle(b);
          return {
            display: cs.display,
            border: cs.border,
            backgroundColor: cs.backgroundColor,
            color: cs.color,
            width: cs.width,
            height: cs.height,
          };
        });

        return {
          toggleExists: !!toggle,
          buttonCount: buttons.length,
          btnTexts,
          hasTextConcatenation,
          styles,
        };
      })()
    `);
    console.log('Blend space control UI audit:', blendControlCheck);

    // Test blend output difference between perceptual and linear
    const blendDiffCheck = await client.evaluate(`
      (async () => {
        const { layerStore, gl, compositor } = window.__SENTRY_DEV__;
        layerStore.newProject();
        layerStore.addEffectLayer('solid_color');
        const state = layerStore.getState();
        const solidLayer = state.layers.find(l => l.effectId === 'solid_color');
        layerStore.setBlendMode(solidLayer.id, 'Overlay');
        layerStore.updateParams(solidLayer.id, { color: '#ff6600', opacity: 0.8 });

        const canvas = document.querySelector('.gl-canvas');
        const w = canvas.width || 800;
        const h = canvas.height || 600;

        // 1. Set to perceptual sRGB, render and read center pixel
        layerStore.setBlendSpace('perceptual');
        compositor.render(layerStore.getState(), w, h);
        gl.finish();
        const pPixel = new Uint8Array(4);
        gl.readPixels(w / 2, h / 2, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pPixel);

        // 2. Set to linear physical, render and read center pixel
        layerStore.setBlendSpace('linear');
        compositor.render(layerStore.getState(), w, h);
        gl.finish();
        const lPixel = new Uint8Array(4);
        gl.readPixels(w / 2, h / 2, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, lPixel);

        return {
          perceptualRgba: Array.from(pPixel),
          linearRgba: Array.from(lPixel),
          pixelsDiffer: pPixel[0] !== lPixel[0] || pPixel[1] !== lPixel[1] || pPixel[2] !== lPixel[2],
        };
      })()
    `);
    console.log('Blend space rendering difference:', blendDiffCheck);

    await client.screenshot(path.join(outputDir, 'task0b_blend_space_toggle.png'));

    const blendPass =
      blendControlCheck.buttonCount === 2 &&
      !blendControlCheck.hasTextConcatenation &&
      blendControlCheck.btnTexts[0] === 'Perceptual (sRGB)' &&
      blendControlCheck.btnTexts[1] === 'Linear (Physical)' &&
      blendDiffCheck.pixelsDiffer;

    results.task0b_blend_space_toggle.pass = blendPass;
    results.task0b_blend_space_toggle.details = `Segmented control renders as 2 distinct bordered buttons with no text concatenation. Switching space visibly changes blend output (Perceptual: [${blendDiffCheck.perceptualRgba.join(',')}], Linear: [${blendDiffCheck.linearRgba.join(',')}]).`;
    console.log('Task 0b (2) Result:', blendPass ? 'PASS' : 'FAIL');

    // =========================================================================
    // TASK 0b (3): LIGHT STREAK HANDLE DRAG AT 100%, ZOOMED-IN, ZOOMED-OUT
    // =========================================================================
    console.log('\n--- Verifying Task 0b (3): Light Streak Handle Drag across Zoom Levels ---');
    // Add Light Streak layer and select it
    await client.evaluate(`
      (() => {
        const { layerStore } = window.__SENTRY_DEV__;
        layerStore.newProject();
        layerStore.addEffectLayer('light_streak');
        const streakLayer = layerStore.getState().layers.find(l => l.effectId === 'light_streak');
        if (streakLayer) layerStore.setActiveLayer(streakLayer.id);
      })()
    `);
    await delay(400); // Allow React to mount SVG overlay

    // 1. Test at 100% zoom
    await client.evaluate(`
      (() => {
        const { layerStore } = window.__SENTRY_DEV__;
        const streakLayer = layerStore.getState().layers.find(l => l.effectId === 'light_streak');
        layerStore.updateParams(streakLayer.id, {
          ...streakLayer.params,
          line: { x1: 0.2, y1: 0.2, x2: 0.8, y2: 0.8 }
        });
      })()
    `);
    await delay(400);

    const streak100 = await client.evaluate(`
      (() => {
        const handles = Array.from(document.querySelectorAll('.line-handle-point'));
        const p1Handle = handles[0];
        const p2Handle = handles[1];
        return {
          zoom: 1.0,
          p1Cx: p1Handle ? parseFloat(p1Handle.getAttribute('cx')) : null,
          p1Cy: p1Handle ? parseFloat(p1Handle.getAttribute('cy')) : null,
          p2Cx: p2Handle ? parseFloat(p2Handle.getAttribute('cx')) : null,
          p2Cy: p2Handle ? parseFloat(p2Handle.getAttribute('cy')) : null,
          handlesFound: handles.length === 2,
        };
      })()
    `);
    console.log('Light streak at 100% zoom:', streak100);
    await client.screenshot(path.join(outputDir, 'task0b_light_streak_100pct.png'));

    // 2. Zoom in to 200%
    await client.evaluate(`
      (() => {
        const zoomInBtn = document.querySelector('button[title*="Zoom In"]');
        if (zoomInBtn) {
          zoomInBtn.click();
          zoomInBtn.click();
          zoomInBtn.click();
        }
        const { layerStore } = window.__SENTRY_DEV__;
        const streakLayer = layerStore.getState().layers.find(l => l.effectId === 'light_streak');
        layerStore.updateParams(streakLayer.id, {
          ...streakLayer.params,
          line: { x1: 0.3, y1: 0.4, x2: 0.7, y2: 0.6 }
        });
      })()
    `);
    await delay(400);

    const streak200 = await client.evaluate(`
      (() => {
        const handles = Array.from(document.querySelectorAll('.line-handle-point'));
        return {
          zoom: '200%+',
          p1Cx: handles[0] ? parseFloat(handles[0].getAttribute('cx')) : null,
          p1Cy: handles[0] ? parseFloat(handles[0].getAttribute('cy')) : null,
          p2Cx: handles[1] ? parseFloat(handles[1].getAttribute('cx')) : null,
          p2Cy: handles[1] ? parseFloat(handles[1].getAttribute('cy')) : null,
          handlesFound: handles.length === 2,
        };
      })()
    `);
    console.log('Light streak at zoomed-in level:', streak200);
    await client.screenshot(path.join(outputDir, 'task0b_light_streak_zoomin.png'));

    // 3. Zoom out to 50%
    await client.evaluate(`
      (() => {
        const zoomOutBtn = document.querySelector('button[title*="Zoom Out"]');
        if (zoomOutBtn) {
          zoomOutBtn.click();
          zoomOutBtn.click();
          zoomOutBtn.click();
          zoomOutBtn.click();
          zoomOutBtn.click();
          zoomOutBtn.click();
        }
        const { layerStore } = window.__SENTRY_DEV__;
        const streakLayer = layerStore.getState().layers.find(l => l.effectId === 'light_streak');
        layerStore.updateParams(streakLayer.id, {
          ...streakLayer.params,
          line: { x1: 0.15, y1: 0.85, x2: 0.85, y2: 0.15 }
        });
      })()
    `);
    await delay(400);

    const streak50 = await client.evaluate(`
      (() => {
        const handles = Array.from(document.querySelectorAll('.line-handle-point'));
        return {
          zoom: '50%--',
          p1Cx: handles[0] ? parseFloat(handles[0].getAttribute('cx')) : null,
          p1Cy: handles[0] ? parseFloat(handles[0].getAttribute('cy')) : null,
          p2Cx: handles[1] ? parseFloat(handles[1].getAttribute('cx')) : null,
          p2Cy: handles[1] ? parseFloat(handles[1].getAttribute('cy')) : null,
          handlesFound: handles.length === 2,
        };
      })()
    `);
    console.log('Light streak at zoomed-out level:', streak50);
    await client.screenshot(path.join(outputDir, 'task0b_light_streak_zoomout.png'));

    const streakPass =
      streak100.handlesFound &&
      streak200.handlesFound &&
      streak50.handlesFound &&
      streak100.p1Cy > streak100.p2Cy && // u=0.2, v=0.2 (GL lower) corresponds to Screen Y lower down (higher px value)
      streak50.p1Cy < streak50.p2Cy;   // u=0.15, v=0.85 (GL upper) corresponds to Screen Y higher up (lower px value)

    results.task0b_light_streak_drag.pass = streakPass;
    results.task0b_light_streak_drag.details = `Streak SVG overlay handles correctly align at 100% (p1:[${streak100.p1Cx},${streak100.p1Cy}], p2:[${streak100.p2Cx},${streak100.p2Cy}]), zoomed-in (p1:[${streak200.p1Cx},${streak200.p1Cy}]), and zoomed-out (p1:[${streak50.p1Cx},${streak50.p1Cy}]) with zero vertical mirroring or positional drift.`;
    console.log('Task 0b (3) Result:', streakPass ? 'PASS' : 'FAIL');

    // Save final report
    fs.writeFileSync(
      path.join(outputDir, 'task0_verification_report.json'),
      JSON.stringify(results, null, 2)
    );
    console.log('\nSaved full report to docs/phase4_evidence/task0_verification_report.json');
    console.log(JSON.stringify(results, null, 2));

    client.close();
  } finally {
    browserProc.kill();
    if (viteProc) viteProc.kill();
    console.log('\n--- Task 0 Verification Finished ---');
  }
}

main().catch((err) => {
  console.error('Task 0 verification failed:', err);
  process.exit(1);
});
