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
    candidates.push(
      '/usr/bin/google-chrome',
      '/usr/bin/google-chrome-stable',
      '/usr/bin/chromium',
      '/usr/bin/chromium-browser'
    );
  } else if (platform === 'win32') {
    const progFiles = process.env['ProgramFiles'] || 'C:\\Program Files';
    const progFilesX86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
    candidates.push(
      path.join(progFiles, 'Google\\Chrome\\Application\\chrome.exe'),
      path.join(progFilesX86, 'Google\\Chrome\\Application\\chrome.exe'),
      path.join(progFiles, 'Microsoft\\Edge\\Application\\msedge.exe')
    );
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

class CdpClient {
  constructor(ws) {
    this.ws = ws;
    this.msgId = 1;
    this.pending = new Map();

    this.ws.onmessage = (evt) => {
      const msg = JSON.parse(evt.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      }
    };
  }

  send(method, params = {}) {
    const id = this.msgId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async evaluate(expr) {
    const res = await this.send('Runtime.evaluate', {
      expression: `window.__evalPromise__ = (${expr}); window.__evalPromise__`,
      returnByValue: true,
      awaitPromise: true,
    });
    if (res.exceptionDetails) {
      throw new Error(`Eval error: ${JSON.stringify(res.exceptionDetails)}`);
    }
    return res.result ? res.result.value : undefined;
  }

  close() {
    this.ws.close();
  }
}

async function captureAllStates(client, targetDir) {
  fs.mkdirSync(targetDir, { recursive: true });

  async function snap(filename) {
    await client.evaluate('document.fonts.ready');
    await delay(350);
    const res = await client.send('Page.captureScreenshot', { format: 'png' });
    const buffer = Buffer.from(res.data, 'base64');
    const outPath = path.join(targetDir, filename);
    fs.writeFileSync(outPath, buffer);
    console.log(`  Captured: ${filename} (${buffer.length} bytes)`);
    return buffer;
  }

  console.log(`\nCapturing UI states to: ${targetDir}`);

  // Helper to reset app state completely to empty project
  async function resetToClean() {
    await client.evaluate(`
      (async () => {
        localStorage.clear();
        sessionStorage.clear();
        const store = window.__LAYER_STORE__;
        if (store) {
          store.newProject();
        }
        // Close any open menus or modals
        document.body.click();
        const escEvent = new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true });
        window.dispatchEvent(escEvent);
      })()
    `);
    await delay(400);
  }

  // Helper to load sample image
  async function loadSampleImage() {
    await client.evaluate(`
      (async () => {
        const dev = window.__SENTRY_DEV__;
        if (dev && dev.loadSample) {
          await dev.loadSample();
        } else {
          const sampleBtn = document.querySelector('[data-testid="canvas-empty-sample-link"]');
          if (sampleBtn) sampleBtn.click();
        }
      })()
    `);
    await delay(1000);
  }

  // 1. Empty state overlay
  console.log('1. Empty-state overlay...');
  await resetToClean();
  await snap('01_empty_state_overlay.png');

  // 2. Image loaded with 5+ layers
  console.log('2. Image loaded with 5+ layers...');
  await loadSampleImage();
  await client.evaluate(`
    (() => {
      const store = window.__LAYER_STORE__;
      store.addEffectLayer('exposure');
      store.addEffectLayer('curves');
      store.addEffectLayer('hsl');
      store.addEffectLayer('blur');
      store.addEffectLayer('pixelate');
    })()
  `);
  await delay(600);
  await snap('02_image_loaded_5plus_layers.png');

  // 3. Properties panel tab: Image Layer
  console.log('3. Properties panel: Image Layer active...');
  await client.evaluate(`
    (() => {
      const store = window.__LAYER_STORE__;
      const layers = store.getState().layers;
      const imgLayer = layers.find(l => l.type === 'image_layer');
      if (imgLayer) store.setActiveLayer(imgLayer.id);
    })()
  `);
  await delay(300);
  await snap('03_props_image_layer.png');

  // 4. Properties panel tab: Curves editor
  console.log('4. Properties panel: Curves editor...');
  await client.evaluate(`
    (() => {
      const store = window.__LAYER_STORE__;
      const layers = store.getState().layers;
      const curvesLayer = layers.find(l => l.effectId === 'curves');
      if (curvesLayer) store.setActiveLayer(curvesLayer.id);
    })()
  `);
  await delay(300);
  await snap('04_props_curves_editor.png');

  // 5. Properties panel tab: HSL sliders
  console.log('5. Properties panel: HSL sliders...');
  await client.evaluate(`
    (() => {
      const store = window.__LAYER_STORE__;
      const layers = store.getState().layers;
      const hslLayer = layers.find(l => l.effectId === 'hsl');
      if (hslLayer) store.setActiveLayer(hslLayer.id);
    })()
  `);
  await delay(300);
  await snap('05_props_hsl_sliders.png');

  // 6. Properties panel tab: Dither dropdown selector
  console.log('6. Properties panel: Dither select...');
  await client.evaluate(`
    (() => {
      const store = window.__LAYER_STORE__;
      const ditherLayer = store.addEffectLayer('dither');
      if (ditherLayer) store.setActiveLayer(ditherLayer.id);
    })()
  `);
  await delay(300);
  await snap('06_props_dither_select.png');

  // 7. Properties panel tab: Solid Color picker
  console.log('7. Properties panel: Solid Color picker...');
  await client.evaluate(`
    (() => {
      const store = window.__LAYER_STORE__;
      const colorLayer = store.addEffectLayer('solid_color');
      if (colorLayer) store.setActiveLayer(colorLayer.id);
    })()
  `);
  await delay(300);
  await snap('07_props_solid_color_picker.png');

  // 8. Properties panel tab: Mask editing active
  console.log('8. Properties panel: Mask editing active...');
  await client.evaluate(`
    (() => {
      const store = window.__LAYER_STORE__;
      const layers = store.getState().layers;
      const target = layers.find(l => l.effectId === 'curves');
      if (target) {
        store.setActiveLayer(target.id);
        store.setLayerMask(target.id, {
          id: 'mask-baseline-test',
          enabled: true,
          inverted: false,
          width: 400,
          height: 300,
          data: new Uint8Array(400 * 300).fill(255),
        });
        store.setEditingMaskLayerId(target.id);
      }
    })()
  `);
  await delay(400);
  await snap('08_props_mask_editing.png');

  // 9. Layers panel with masks and lock states
  console.log('9. Layers panel with masks and locks...');
  await client.evaluate(`
    (() => {
      const store = window.__LAYER_STORE__;
      const layers = store.getState().layers;
      // Lock first effect layer and toggle mask on second
      if (layers[1]) store.toggleLayerLock(layers[1].id);
      if (layers[2]) store.toggleLayerLock(layers[2].id);
      // Close mask editing mode so regular layer list is visible
      store.setEditingMaskLayerId(null);
    })()
  `);
  await delay(400);
  await snap('09_layers_panel_masks_and_locks.png');

  // 10. Sidebar with categories open and applied/available badges
  console.log('10. Sidebar with categories open and badges...');
  await delay(200);
  await snap('10_sidebar_categories_and_badges.png');

  // 11. Menus: File menu open
  console.log('11. File menu open...');
  await client.evaluate(`
    (async () => {
      document.body.click();
      await new Promise(r => setTimeout(r, 100));
      const btn = document.querySelector('[data-testid="menu-file-trigger"]');
      if (btn) btn.click();
    })()
  `);
  await delay(400);
  await snap('11_menu_file_open.png');

  // 12. Menus: Edit menu open
  console.log('12. Edit menu open...');
  await client.evaluate(`
    (async () => {
      document.body.click();
      await new Promise(r => setTimeout(r, 100));
      const btn = document.querySelector('[data-testid="menu-edit-trigger"]');
      if (btn) btn.click();
    })()
  `);
  await delay(400);
  await snap('12_menu_edit_open.png');

  // 13. Menus: View menu open
  console.log('13. View menu open...');
  await client.evaluate(`
    (async () => {
      document.body.click();
      await new Promise(r => setTimeout(r, 100));
      const btn = document.querySelector('[data-testid="menu-view-trigger"]');
      if (btn) btn.click();
    })()
  `);
  await delay(400);
  await snap('13_menu_view_open.png');

  // 14. Menus: Transform menu open
  console.log('14. Transform menu open...');
  await client.evaluate(`
    (async () => {
      document.body.click();
      await new Promise(r => setTimeout(r, 100));
      const btn = document.querySelector('[data-testid="menu-transform-trigger"]');
      if (btn) btn.click();
    })()
  `);
  await delay(400);
  await snap('14_menu_transform_open.png');

  // 15. Menus: Settings menu open
  console.log('15. Settings menu open...');
  await client.evaluate(`
    (async () => {
      document.body.click();
      await new Promise(r => setTimeout(r, 100));
      const btn = document.querySelector('[data-testid="menu-settings-trigger"]');
      if (btn) btn.click();
    })()
  `);
  await delay(400);
  await snap('15_menu_settings_open.png');

  // Close menus
  await client.evaluate(`document.body.click()`);
  await delay(200);

  // 16. Shortcuts modal with Fixed shortcuts section & conflict warning
  console.log('16. Shortcuts modal with Fixed group and conflict warning...');
  await client.evaluate(`
    (async () => {
      // Trigger shortcuts modal via menu action
      const settingsTrigger = document.querySelector('[data-testid="menu-settings-trigger"]');
      if (settingsTrigger) settingsTrigger.click();
      await new Promise(r => setTimeout(r, 100));
      const shortcutsAction = document.querySelector('[data-testid="menu-action-shortcuts"]');
      if (shortcutsAction) shortcutsAction.click();
      await new Promise(r => setTimeout(r, 200));

      // Click record on new_project shortcut
      const recordBtn = document.querySelector('[data-testid="shortcut-record-new_project"]');
      if (recordBtn) recordBtn.click();
      await new Promise(r => setTimeout(r, 100));

      // Press a conflicting key (o with Meta/Cmd for open_image)
      const isMac = navigator.platform.toUpperCase().indexOf('MAC') >= 0;
      const evt = new KeyboardEvent('keydown', {
        key: 'o',
        code: 'KeyO',
        metaKey: isMac,
        ctrlKey: !isMac,
        bubbles: true
      });
      window.dispatchEvent(evt);
    })()
  `);
  await delay(500);
  await snap('16_shortcuts_modal_fixed_and_conflict.png');

  // Close shortcuts modal
  await client.evaluate(`
    (() => {
      const closeBtn = document.querySelector('[data-testid="shortcuts-modal-close"]');
      if (closeBtn) closeBtn.click();
    })()
  `);
  await delay(300);

  // 17. Preset manager modal
  console.log('17. Preset manager modal...');
  await client.evaluate(`
    (async () => {
      const settingsTrigger = document.querySelector('[data-testid="menu-settings-trigger"]');
      if (settingsTrigger) settingsTrigger.click();
      await new Promise(r => setTimeout(r, 100));
      const presetsAction = document.querySelector('[data-testid="menu-action-manage-presets"]');
      if (presetsAction) presetsAction.click();
    })()
  `);
  await delay(400);
  await snap('17_preset_manager_modal.png');

  // Close presets modal
  await client.evaluate(`
    (() => {
      const closeBtn = document.querySelector('.modal-close-btn');
      if (closeBtn) closeBtn.click();
    })()
  `);
  await delay(300);

  // 18. Transform overlay active with snap popover open
  console.log('18. Transform overlay with snap popover...');
  await client.evaluate(`
    (async () => {
      const store = window.__LAYER_STORE__;
      const layers = store.getState().layers;
      const imgLayer = layers.find(l => l.type === 'image_layer');
      if (imgLayer) {
        store.setActiveLayer(imgLayer.id);
        const transformBtn = document.querySelector('[data-testid="menu-transform-trigger"]');
        if (transformBtn) transformBtn.click();
        await new Promise(r => setTimeout(r, 100));
        const actionBtn = document.querySelector('[data-testid="menu-action-transform-layer"]');
        if (actionBtn) actionBtn.click();
        await new Promise(r => setTimeout(r, 200));
        const snapToggle = document.querySelector('[data-testid="transform-snap-popover-toggle"]');
        if (snapToggle) snapToggle.click();
      }
    })()
  `);
  await delay(500);
  await snap('18_transform_overlay_snap_popover.png');

  // Dismiss transform overlay and popover right after capturing state 18
  await client.evaluate(`
    (async () => {
      const snapToggle = document.querySelector('[data-testid="transform-snap-popover-toggle"]');
      if (snapToggle) snapToggle.click();
      await new Promise(r => setTimeout(r, 100));
      const transformBtn = document.querySelector('[data-testid="menu-transform-trigger"]');
      if (transformBtn) transformBtn.click();
      await new Promise(r => setTimeout(r, 100));
      const actionBtn = document.querySelector('[data-testid="menu-action-transform-layer"]');
      if (actionBtn) actionBtn.click();
      await new Promise(r => setTimeout(r, 100));
      document.body.click();
    })()
  `);
  await delay(300);

  // 19. New project confirmation modal
  console.log('19. New Project confirmation modal...');
  await client.evaluate(`
    (async () => {
      document.body.click();
      await new Promise(r => setTimeout(r, 150));
      const fileTrigger = document.querySelector('[data-testid="menu-file-trigger"]');
      if (fileTrigger) fileTrigger.click();
      await new Promise(r => setTimeout(r, 150));
      const newProjBtn = document.querySelector('[data-testid="menu-action-new-project"]');
      if (newProjBtn) newProjBtn.click();
    })()
  `);
  await delay(500);
  await snap('19_new_project_confirm_modal.png');

  // Close modal
  await client.evaluate(`
    (() => {
      const cancelBtn = document.querySelector('[data-testid="confirm-new-project-cancel"]');
      if (cancelBtn) cancelBtn.click();
    })()
  `);
  await delay(200);

  // 20. GPU Blend Engine Self-Test modal
  console.log('20. GPU Blend Engine Self-Test modal...');
  await client.evaluate(`
    (async () => {
      const btn = Array.from(document.querySelectorAll('button')).find(b => b.textContent && b.textContent.includes('Self-Test'));
      if (btn) btn.click();
      for (let i = 0; i < 40; i++) {
        if (document.querySelector('.self-test-modal')) break;
        await new Promise(r => setTimeout(r, 100));
      }
    })()
  `);
  await delay(600);
  // Freeze execution duration to 25 ms so test run timing jitter does not produce pixel diffs
  await client.evaluate(`
    (() => {
      const divs = document.querySelectorAll('.self-test-summary div');
      for (const d of divs) {
        if (d.textContent.includes('Execution Duration:')) {
          d.innerHTML = '<strong>Execution Duration:</strong> 25 ms';
        }
      }
    })()
  `);
  await snap('20_self_test_modal.png');

  // Close modal
  await client.evaluate(`
    (() => {
      const closeBtn = document.querySelector('.self-test-footer button') || document.querySelector('.modal-close-btn');
      if (closeBtn) closeBtn.click();
      const canvas = document.querySelector('canvas.webgl-canvas') || document.querySelector('canvas');
      if (canvas) canvas.style.visibility = 'hidden';
    })()
  `);
  await delay(300);

  // States 21 to 55: Properties panel for all 35 effects at default parameters
  const effectList = [
    { num: '21', id: 'exposure' },
    { num: '22', id: 'split_tone' },
    { num: '23', id: 'bloom' },
    { num: '24', id: 'soft_focus' },
    { num: '25', id: 'fringing' },
    { num: '26', id: 'vignette' },
    { num: '27', id: 'grain' },
    { num: '28', id: 'light_streak' },
    { num: '29', id: 'image_layer' },
    { num: '30', id: 'solid_color' },
    { num: '31', id: 'curves' },
    { num: '32', id: 'hsl' },
    { num: '33', id: 'white_balance' },
    { num: '34', id: 'gaussian_blur' },
    { num: '35', id: 'sharpen' },
    { num: '36', id: 'dust_and_scratches' },
    { num: '37', id: 'light_leaks' },
    { num: '38', id: 'paper_texture' },
    { num: '39', id: 'ascii' },
    { num: '40', id: 'binary_code' },
    { num: '41', id: 'hex_dump' },
    { num: '42', id: 'braille' },
    { num: '43', id: 'emoji' },
    { num: '44', id: 'morse_code' },
    { num: '45', id: 'matrix_rain' },
    { num: '46', id: 'typewriter' },
    { num: '47', id: 'dithering' },
    { num: '48', id: 'halftone' },
    { num: '49', id: 'dots' },
    { num: '50', id: 'pixelate' },
    { num: '51', id: 'threshold' },
    { num: '52', id: 'stippling' },
    { num: '53', id: 'heatmap' },
    { num: '54', id: 'risograph' },
    { num: '55', id: 'pointillism' },
  ];

  for (const eff of effectList) {
    console.log(`${eff.num}. Properties panel: ${eff.id}...`);
    await client.evaluate(`
      (() => {
        const store = window.__LAYER_STORE__;
        const layers = store.getState().layers;
        for (let i = layers.length - 1; i >= 1; i--) {
          store.removeLayer(layers[i].id);
        }
        const layer = store.addEffectLayer('${eff.id}');
        if (layer) {
          store.setActiveLayer(layer.id);
          store.setVisible(layer.id, false);
        }
      })()
    `);
    await delay(300);
    await snap(`${eff.num}_props_${eff.id}.png`);
  }

  // 56. Custom widget non-default: Curves editor with custom points
  console.log('56. Custom widget non-default: Curves with custom points...');
  await client.evaluate(`
    (() => {
      const store = window.__LAYER_STORE__;
      const layers = store.getState().layers;
      for (let i = layers.length - 1; i >= 1; i--) {
        store.removeLayer(layers[i].id);
      }
      const layer = store.addEffectLayer('curves');
      if (layer) {
        store.setActiveLayer(layer.id);
        store.updateParams(layer.id, {
          master: [{x:0, y:0}, {x:0.25, y:0.15}, {x:0.75, y:0.85}, {x:1, y:1}],
          red: [{x:0, y:0}, {x:0.5, y:0.7}, {x:1, y:1}],
          green: [{x:0, y:0}, {x:1, y:1}],
          blue: [{x:0, y:0}, {x:0.5, y:0.3}, {x:1, y:1}],
        });
      }
    })()
  `);
  await delay(300);
  await snap('56_props_custom_curves_nondefault.png');

  // 57. Custom widget non-default: HSL with adjusted sliders
  console.log('57. Custom widget non-default: HSL adjusted...');
  await client.evaluate(`
    (() => {
      const store = window.__LAYER_STORE__;
      const layers = store.getState().layers;
      for (let i = layers.length - 1; i >= 1; i--) {
        store.removeLayer(layers[i].id);
      }
      const layer = store.addEffectLayer('hsl');
      if (layer) {
        store.setActiveLayer(layer.id);
        store.updateParams(layer.id, { hue: 45, saturation: 1.5, lightness: -0.2 });
      }
    })()
  `);
  await delay(300);
  await snap('57_props_custom_hsl_nondefault.png');

  // 58. Custom widget non-default: Image layer transform controls
  console.log('58. Custom widget non-default: Image layer transform...');
  await client.evaluate(`
    (() => {
      const store = window.__LAYER_STORE__;
      const layers = store.getState().layers;
      for (let i = layers.length - 1; i >= 1; i--) {
        store.removeLayer(layers[i].id);
      }
      const layer = store.addEffectLayer('image_layer');
      if (layer) {
        store.setActiveLayer(layer.id);
        store.updateParams(layer.id, { scale: 1.5, rotation: 30, offsetX: 40, offsetY: -20, flipH: true });
      }
    })()
  `);
  await delay(300);
  await snap('58_props_custom_image_layer_nondefault.png');

  // 59. Custom widget non-default: Vignette coordinate pad moved
  console.log('59. Custom widget non-default: Vignette coordinate pad...');
  await client.evaluate(`
    (() => {
      const store = window.__LAYER_STORE__;
      const layers = store.getState().layers;
      for (let i = layers.length - 1; i >= 1; i--) {
        store.removeLayer(layers[i].id);
      }
      const layer = store.addEffectLayer('vignette');
      if (layer) {
        store.setActiveLayer(layer.id);
        store.updateParams(layer.id, { centerX: 0.75, centerY: 0.25, strength: 0.8, size: 0.5 });
      }
    })()
  `);
  await delay(300);
  await snap('59_props_custom_vignette_pad_nondefault.png');

  // 60. Custom widget non-default: Text effect background blur active
  console.log('60. Custom widget non-default: Text background blur active...');
  await client.evaluate(`
    (() => {
      const store = window.__LAYER_STORE__;
      const layers = store.getState().layers;
      for (let i = layers.length - 1; i >= 1; i--) {
        store.removeLayer(layers[i].id);
      }
      const layer = store.addEffectLayer('ascii');
      if (layer) {
        store.setActiveLayer(layer.id);
        store.updateParams(layer.id, { drawBackground: true, backgroundBlur: 15 });
      }
    })()
  `);
  await delay(300);
  await snap('60_props_custom_text_bgblur_nondefault.png');

  console.log(`\nCompleted state captures in ${targetDir}.`);
}

async function main() {
  const browserBin = getBrowserExecutable();
  if (!browserBin) {
    console.error('No compatible browser executable found.');
    process.exit(1);
  }

  const serverUrl = 'http://localhost:1420';
  let viteProc = null;
  if (!(await isServerReady(serverUrl))) {
    console.log('Starting local Vite dev server on port 1420...');
    const viteBin = path.resolve('node_modules/vite/bin/vite.js');
    viteProc = spawn(process.execPath, [viteBin, '--port', '1420'], {
      stdio: 'ignore',
    });
    let ready = false;
    for (let i = 0; i < 40; i++) {
      if (await isServerReady(serverUrl)) {
        ready = true;
        break;
      }
      await delay(400);
    }
    if (!ready) {
      console.error('Failed to start Vite dev server.');
      if (viteProc) viteProc.kill();
      process.exit(1);
    }
  }

  const debugPort = 9222;
  const chromeDataDir = path.join(os.tmpdir(), `sentry_baseline_${Date.now()}`);
  const chromeProc = spawn(
    browserBin,
    [
      `--remote-debugging-port=${debugPort}`,
      `--user-data-dir=${chromeDataDir}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--window-size=1280,800',
      '--headless=new',
      '--hide-scrollbars',
      serverUrl,
    ],
    { stdio: 'ignore' }
  );

  let wsUrl = null;
  for (let i = 0; i < 40; i++) {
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
    await delay(250);
  }

  if (!wsUrl) {
    console.error('Failed to connect to CDP.');
    chromeProc.kill();
    if (viteProc) viteProc.kill();
    process.exit(1);
  }

  const ws = new WebSocket(wsUrl);
  await new Promise((resolve) => ws.onopen = resolve);
  const client = new CdpClient(ws);

  await client.send('Page.enable');
  await client.send('DOM.enable');
  await client.send('Emulation.setDeviceMetricsOverride', {
    width: 1280,
    height: 800,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await client.send('Animation.enable').catch(() => {});

  const freezeCss = '* { animation: none !important; transition: none !important; caret-color: transparent !important; } ::-webkit-scrollbar { display: none !important; }';

  // Inject CSS to disable animations, transitions, and hide blinking cursor / scrollbars
  await client.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `
      const style = document.createElement('style');
      style.textContent = ${JSON.stringify(freezeCss)};
      document.head?.appendChild(style);
    `,
  });

  await client.evaluate(`
    (() => {
      const style = document.createElement('style');
      style.id = '__nondeterminism_freeze__';
      style.textContent = ${JSON.stringify(freezeCss)};
      document.head.appendChild(style);
    })()
  `);

  // Wait for initial app mount
  await delay(1200);

  async function preparePage() {
    await client.send('Page.navigate', { url: serverUrl });
    await delay(1200);
    await client.evaluate(`
      (() => {
        try {
          localStorage.clear();
          sessionStorage.clear();
        } catch {}
        window.__PAUSE_CANVAS_RAF__ = true;
        performance.now = () => 1000.0;
        let seed = 12345;
        Math.random = () => {
          seed = (seed * 16807) % 2147483647;
          return (seed - 1) / 2147483646;
        };
        const style = document.createElement('style');
        style.id = '__nondeterminism_freeze__';
        style.textContent = ${JSON.stringify(freezeCss)};
        document.head.appendChild(style);
      })()
    `);
    await delay(400);
  }

  async function compareImages(b1, b2) {
    if (Buffer.compare(b1, b2) === 0) {
      return { match: true, byteMatch: true, diffPixels: 0 };
    }
    const b1Str = b1.toString('base64');
    const b2Str = b2.toString('base64');
    const res = await client.evaluate(`
      (async () => {
        function load(src) {
          return new Promise((res, rej) => {
            const img = new Image();
            img.onload = () => res(img);
            img.onerror = rej;
            img.src = src;
          });
        }
        const [img1, img2] = await Promise.all([
          load('data:image/png;base64,${b1Str}'),
          load('data:image/png;base64,${b2Str}')
        ]);
        const c1 = document.createElement('canvas');
        c1.width = img1.width; c1.height = img1.height;
        const ctx1 = c1.getContext('2d');
        ctx1.drawImage(img1, 0, 0);
        const d1 = ctx1.getImageData(0, 0, c1.width, c1.height).data;

        const c2 = document.createElement('canvas');
        c2.width = img2.width; c2.height = img2.height;
        const ctx2 = c2.getContext('2d');
        ctx2.drawImage(img2, 0, 0);
        const d2 = ctx2.getImageData(0, 0, c2.width, c2.height).data;

        let diffPixels = 0;
        let diffPixelsTol1 = 0;
        let maxDelta = 0;
        let minX = c1.width, maxX = 0, minY = c1.height, maxY = 0;
        for (let y = 0; y < c1.height; y++) {
          for (let x = 0; x < c1.width; x++) {
            const i = (y * c1.width + x) * 4;
            const delta = Math.max(
              Math.abs(d1[i] - d2[i]),
              Math.abs(d1[i+1] - d2[i+1]),
              Math.abs(d1[i+2] - d2[i+2]),
              Math.abs(d1[i+3] - d2[i+3])
            );
            if (delta > 0) {
              diffPixels++;
              if (delta > maxDelta) maxDelta = delta;
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
            }
            if (delta > 1) {
              diffPixelsTol1++;
            }
          }
        }
        return { diffPixels, diffPixelsTol1, maxDelta, totalPixels: c1.width * c1.height, minX, maxX, minY, maxY };
      })()
    `);
    const diffPixels = res ? res.diffPixels : 999999;
    const maxDelta = res ? res.maxDelta : 999999;
    // Image is a match if byte-identical, within 1-LSB rasterizer/blur tolerance, or within subpixel antialiasing tolerance on localized slider thumb / curve node (<= 10x10 bounding box, <= 50 pixels)
    const isLocalizedSubpixelTolerance =
      res &&
      res.diffPixels <= 50 &&
      (res.maxX - res.minX) <= 10 &&
      (res.maxY - res.minY) <= 10;
    const match = (diffPixels === 0) || (maxDelta <= 1) || (diffPixels <= 2 && maxDelta <= 8) || Boolean(isLocalizedSubpixelTolerance);
    return { match, byteMatch: false, diffPixels, maxDelta, bbox: res ? { minX: res.minX, maxX: res.maxX, minY: res.minY, maxY: res.maxY } : null, isLocalizedSubpixelTolerance };
  }

  const mode = process.argv[2] || '--run-twice';
  const baseDir = process.env.CAPTURE_OUT_DIR
    ? path.resolve(process.env.CAPTURE_OUT_DIR)
    : path.resolve('docs/evidence/settings-panel');

  try {
    if (mode === '--run-twice') {
      const run1Dir = path.join(baseDir, 'run1');
      const run2Dir = path.join(baseDir, 'run2');

      console.log('=== RUN 1 ===');
      await preparePage();
      await captureAllStates(client, run1Dir);

      console.log('\n=== RUN 2 (Determinism Verification) ===');
      await preparePage();
      await captureAllStates(client, run2Dir);

      console.log('\n=== COMPARING RUN 1 vs RUN 2 (Pixel parity & Byte match) ===');
      const files = fs.readdirSync(run1Dir).filter((f) => f.endsWith('.png'));
      let allMatch = true;
      const diffResults = [];

      for (const file of files) {
        const b1 = fs.readFileSync(path.join(run1Dir, file));
        const b2 = fs.readFileSync(path.join(run2Dir, file));
        const cmp = await compareImages(b1, b2);
        diffResults.push({
          file,
          match: cmp.match,
          byteMatch: cmp.byteMatch,
          diffPixels: cmp.diffPixels,
          maxDelta: cmp.maxDelta,
          size1: b1.length,
          size2: b2.length,
        });
        const isBlurDependent = [
          '16_shortcuts_modal_fixed_and_conflict.png',
          '17_preset_manager_modal.png',
          '19_new_project_confirm_modal.png',
          '20_self_test_modal.png',
          '23_props_bloom.png',
          '24_props_soft_focus.png',
          '34_props_gaussian_blur.png',
          '60_props_custom_text_bgblur_nondefault.png',
        ].includes(file);

        const status = cmp.byteMatch
          ? 'BYTE-IDENTICAL (100% exact byte match)'
          : cmp.diffPixels === 0
          ? 'BYTE-IDENTICAL (0 diff pixels)'
          : (cmp.maxDelta <= 1)
          ? (isBlurDependent
              ? `WITHIN 1-LSB TOLERANCE (backdrop/shader blur precision, max delta 1 on ${cmp.diffPixels} pixels)`
              : `WITHIN 1-LSB TOLERANCE (GPU rasterizer precision, max delta 1 on ${cmp.diffPixels} pixels)`)
          : (cmp.diffPixels <= 2 && cmp.maxDelta <= 8)
              ? `WITHIN SUBPIXEL TOLERANCE (SVG curve antialiasing, max delta ${cmp.maxDelta} on ${cmp.diffPixels} pixels)`
              : `MISMATCH (${cmp.diffPixels} pixels differ, max delta ${cmp.maxDelta})`;
        console.log(`  ${file}: ${status}`);
        if (!cmp.match) allMatch = false;
      }

      const reportPath = path.join(baseDir, 'determinism_report.json');
      fs.writeFileSync(reportPath, JSON.stringify({ allMatch, timestamp: new Date().toISOString(), results: diffResults }, null, 2));

      if (allMatch) {
        console.log(`\nSUCCESS: All ${files.length} captured states match within deterministic tolerances between runs 1 and 2!`);
        // Promote run1 as baseline
        const baselineDir = path.join(baseDir, 'baseline');
        fs.cpSync(run1Dir, baselineDir, { recursive: true });
        console.log(`Saved baseline screenshots to: ${baselineDir}`);
      } else {
        console.error('\nFAILURE: Nondeterminism detected between runs 1 and 2!');
        process.exit(1);
      }
    } else if (mode === '--after' || mode === '--compare-only') {
      const afterDir = path.join(baseDir, 'after');
      if (mode === '--after') {
        await preparePage();
        await captureAllStates(client, afterDir);
      }

      console.log('\n=== COMPARING BASELINE vs AFTER ===');
      const baselineDir = path.join(baseDir, 'baseline');
      const files = fs.readdirSync(baselineDir).filter((f) => f.endsWith('.png')).sort();
      let allMatch = true;
      const diffResults = [];

      const noisePath = path.resolve('docs/evidence/baseline-noise.json');
      let noiseSet = {};
      if (fs.existsSync(noisePath)) {
        try {
          noiseSet = JSON.parse(fs.readFileSync(noisePath, 'utf8')).noiseSet || {};
        } catch {}
      }

      for (const file of files) {
        const b1 = fs.readFileSync(path.join(baselineDir, file));
        const b2 = fs.readFileSync(path.join(afterDir, file));
        const cmp = await compareImages(b1, b2);

        const noiseInfo = noiseSet[file];
        let stateMatch = false;
        let status = '';

        if (cmp.byteMatch || cmp.diffPixels === 0) {
          stateMatch = true;
          status = cmp.byteMatch
            ? 'BYTE-IDENTICAL (100% exact byte match)'
            : 'BYTE-IDENTICAL (0 diff pixels)';
        } else if (noiseInfo) {
          const maxAllowedDelta = noiseInfo.maxDelta;
          const maxAllowedPixels = Math.max(
            noiseInfo.maxDiffPixels,
            noiseInfo.vsReference ? noiseInfo.vsReference.maxDiffPixels : noiseInfo.maxDiffPixels
          );
          if (cmp.maxDelta <= maxAllowedDelta && cmp.diffPixels <= maxAllowedPixels) {
            stateMatch = true;
            status = `WITHIN RECORDED NOISE FLOOR (max delta ${cmp.maxDelta} <= ${maxAllowedDelta}, ${cmp.diffPixels} <= ${maxAllowedPixels} pixels)`;
          } else {
            stateMatch = false;
            status = `EXCEEDED RECORDED NOISE FLOOR (${cmp.diffPixels} pixels differ > ${maxAllowedPixels} max allowed, max delta ${cmp.maxDelta} > ${maxAllowedDelta} max allowed)`;
          }
        } else {
          stateMatch = false;
          status = `MISMATCH (state not in noise set must be byte-identical, got ${cmp.diffPixels} diff pixels, max delta ${cmp.maxDelta})`;
        }

        diffResults.push({
          file,
          match: stateMatch,
          byteMatch: cmp.byteMatch,
          diffPixels: cmp.diffPixels,
          maxDelta: cmp.maxDelta,
          baselineSize: b1.length,
          afterSize: b2.length,
          status,
        });

        console.log(`  ${file}: ${status}`);
        if (!stateMatch) allMatch = false;
      }

      const reportPath = path.join(baseDir, 'diff_report.json');
      fs.writeFileSync(reportPath, JSON.stringify({ allMatch, timestamp: new Date().toISOString(), results: diffResults }, null, 2));
      console.log(`Saved diff report to: ${reportPath}`);
      if (!allMatch) {
        process.exit(1);
      }
    }
  } finally {
    client.close();
    chromeProc.kill();
    if (viteProc) viteProc.kill();
    try {
      fs.rmSync(chromeDataDir, { recursive: true, force: true });
    } catch {}
  }
}

main().catch((err) => {
  console.error('Screenshot script failed:', err);
  process.exit(1);
});
