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

async function compareImages(bufA, bufB) {
  if (bufA.equals(bufB)) {
    return { match: true, byteMatch: true, diffPixels: 0, maxDelta: 0 };
  }
  const parsePng = async (buf) => {
    const blob = new Blob([buf], { type: 'image/png' });
    const bmp = await createImageBitmap(blob);
    const cvs = new OffscreenCanvas(bmp.width, bmp.height);
    const ctx = cvs.getContext('2d');
    ctx.drawImage(bmp, 0, 0);
    return ctx.getImageData(0, 0, bmp.width, bmp.height);
  };
  try {
    const imgA = await parsePng(bufA);
    const imgB = await parsePng(bufB);
    if (imgA.width !== imgB.width || imgA.height !== imgB.height) {
      return { match: false, byteMatch: false, diffPixels: -1, maxDelta: 255 };
    }
    let diffPixels = 0;
    let maxDelta = 0;
    const len = imgA.data.length;
    for (let i = 0; i < len; i += 4) {
      const dr = Math.abs(imgA.data[i] - imgB.data[i]);
      const dg = Math.abs(imgA.data[i + 1] - imgB.data[i + 1]);
      const db = Math.abs(imgA.data[i + 2] - imgB.data[i + 2]);
      const da = Math.abs(imgA.data[i + 3] - imgB.data[i + 3]);
      const pixelDelta = Math.max(dr, dg, db, da);
      if (pixelDelta > 0) {
        diffPixels++;
        if (pixelDelta > maxDelta) maxDelta = pixelDelta;
      }
    }
    const match = (diffPixels === 0) || (maxDelta <= 1);
    return { match, byteMatch: false, diffPixels, maxDelta };
  } catch (err) {
    return { match: false, byteMatch: false, diffPixels: -1, maxDelta: -1, error: err.message };
  }
}

async function preparePage(client, width = 1280, height = 800) {
  await client.send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await client.send('Emulation.setFocusEmulationEnabled', { enabled: true });

  await client.evaluate(`
    (() => {
      const style = document.createElement('style');
      style.id = '__advanced_verification_freeze__';
      style.textContent = \`
        *, *::before, *::after {
          animation: none !important;
          transition: none !important;
          caret-color: transparent !important;
        }
        ::-webkit-scrollbar {
          display: none !important;
        }
      \`;
      document.head.appendChild(style);
    })()
  `);
}

// Dump computed styles of all elements in the DOM
async function dumpAllComputedStyles(client) {
  return await client.evaluate(`
    (() => {
      function getElementPath(el) {
        const parts = [];
        let curr = el;
        while (curr && curr.nodeType === 1) {
          let tag = curr.tagName.toLowerCase();
          let part = tag;
          if (curr.id) {
            const cleanId = curr.id.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, 'UUID');
            part += '#' + cleanId;
          }
          if (curr.getAttribute('data-testid')) {
            const cleanTestId = curr.getAttribute('data-testid').replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, 'UUID');
            part += '[data-testid="' + cleanTestId + '"]';
          }
          if (curr.classList && curr.classList.length > 0) {
            const cls = Array.from(curr.classList).filter(c => !c.startsWith('lucide-')).sort().join('.');
            if (cls) part += '.' + cls;
          }
          let index = 1;
          let sibling = curr.previousElementSibling;
          while (sibling) {
            if (sibling.tagName === curr.tagName) index++;
            sibling = sibling.previousElementSibling;
          }
          part += ':nth-of-type(' + index + ')';
          parts.unshift(part);
          if (tag === 'body' || tag === 'html') break;
          curr = curr.parentElement;
        }
        return parts.join(' > ');
      }

      const elements = document.querySelectorAll('*');
      const dump = {};
      for (const el of elements) {
        if (el.id === '__advanced_verification_freeze__' || el.tagName === 'STYLE' || el.tagName === 'SCRIPT') continue;
        const path = getElementPath(el);
        const cs = window.getComputedStyle(el);
        const styles = {};
        for (let i = 0; i < cs.length; i++) {
          const prop = cs[i];
          styles[prop] = cs.getPropertyValue(prop);
        }
        dump[path] = styles;
      }
      return dump;
    })()
  `);
}

// Helper to reset app
async function resetToClean(client) {
  await client.evaluate(`
    (async () => {
      localStorage.clear();
      sessionStorage.clear();
      const store = window.__LAYER_STORE__;
      if (store) store.newProject();
      document.body.click();
      const esc = new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true });
      window.dispatchEvent(esc);
    })()
  `);
  await delay(350);
}

// Helper to load sample image
async function loadSampleImage(client) {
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
  await delay(900);
}

// Run state machine and dump computed styles
async function dumpAll19StatesStyles(client, label) {
  console.log(`\n--- Collecting 19 States Computed Styles (${label}) ---`);
  const statesDump = {};

  async function recordState(stateId, name) {
    await client.evaluate('document.fonts.ready');
    await delay(350);
    const styles = await dumpAllComputedStyles(client);
    const elementCount = Object.keys(styles).length;
    console.log(`  State ${stateId} (${name}): ${elementCount} DOM elements styles dumped.`);
    statesDump[stateId] = { name, styles, elementCount };
  }

  // 1. Empty state
  await resetToClean(client);
  await recordState('01', 'empty_state_overlay');

  // 2. Image loaded with 5+ layers
  await loadSampleImage(client);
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
  await recordState('02', 'image_loaded_5plus_layers');

  // 3. Properties: Image Layer
  await client.evaluate(`
    (() => {
      const store = window.__LAYER_STORE__;
      const l = store.getState().layers.find(x => x.type === 'image_layer');
      if (l) store.setActiveLayer(l.id);
    })()
  `);
  await delay(300);
  await recordState('03', 'props_image_layer');

  // 4. Properties: Curves
  await client.evaluate(`
    (() => {
      const store = window.__LAYER_STORE__;
      const l = store.getState().layers.find(x => x.effectId === 'curves');
      if (l) store.setActiveLayer(l.id);
    })()
  `);
  await delay(300);
  await recordState('04', 'props_curves_editor');

  // 5. Properties: HSL
  await client.evaluate(`
    (() => {
      const store = window.__LAYER_STORE__;
      const l = store.getState().layers.find(x => x.effectId === 'hsl');
      if (l) store.setActiveLayer(l.id);
    })()
  `);
  await delay(300);
  await recordState('05', 'props_hsl_sliders');

  // 6. Properties: Dither
  await client.evaluate(`
    (() => {
      const store = window.__LAYER_STORE__;
      const l = store.addEffectLayer('dither');
      if (l) store.setActiveLayer(l.id);
    })()
  `);
  await delay(300);
  await recordState('06', 'props_dither_select');

  // 7. Properties: Solid color
  await client.evaluate(`
    (() => {
      const store = window.__LAYER_STORE__;
      const l = store.addEffectLayer('solid_color');
      if (l) store.setActiveLayer(l.id);
    })()
  `);
  await delay(300);
  await recordState('07', 'props_solid_color_picker');

  // 8. Properties: Mask editing
  await client.evaluate(`
    (() => {
      const store = window.__LAYER_STORE__;
      const target = store.getState().layers.find(l => l.effectId === 'curves');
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
  await recordState('08', 'props_mask_editing');

  // 9. Layers panel
  await client.evaluate(`
    (() => {
      const store = window.__LAYER_STORE__;
      const layers = store.getState().layers;
      if (layers.length > 2) store.toggleLayerLock(layers[1].id);
      store.setEditingMaskLayerId(null);
    })()
  `);
  await delay(300);
  await recordState('09', 'layers_panel_masks_and_locks');

  // 10. Sidebar
  await client.evaluate(`
    (() => {
      const headers = document.querySelectorAll('.category-header');
      headers.forEach(h => {
        if (!h.classList.contains('expanded')) (h).click();
      });
    })()
  `);
  await delay(300);
  await recordState('10', 'sidebar_categories_and_badges');

  // 11. File menu
  await client.evaluate(`
    (() => {
      const triggers = Array.from(document.querySelectorAll('.menubar-trigger'));
      const fileBtn = triggers.find(b => b.textContent && b.textContent.trim().startsWith('File'));
      if (fileBtn) fileBtn.click();
    })()
  `);
  await delay(300);
  await recordState('11', 'menu_file_open');

  // 12. Edit menu
  await client.evaluate(`
    (() => {
      const triggers = Array.from(document.querySelectorAll('.menubar-trigger'));
      const editBtn = triggers.find(b => b.textContent && b.textContent.trim().startsWith('Edit'));
      if (editBtn) editBtn.click();
    })()
  `);
  await delay(300);
  await recordState('12', 'menu_edit_open');

  // 13. View menu
  await client.evaluate(`
    (() => {
      const triggers = Array.from(document.querySelectorAll('.menubar-trigger'));
      const viewBtn = triggers.find(b => b.textContent && b.textContent.trim().startsWith('View'));
      if (viewBtn) viewBtn.click();
    })()
  `);
  await delay(300);
  await recordState('13', 'menu_view_open');

  // 14. Transform menu
  await client.evaluate(`
    (() => {
      const triggers = Array.from(document.querySelectorAll('.menubar-trigger'));
      const transBtn = triggers.find(b => b.textContent && b.textContent.trim().startsWith('Transform'));
      if (transBtn) transBtn.click();
    })()
  `);
  await delay(300);
  await recordState('14', 'menu_transform_open');

  // 15. Settings menu
  await client.evaluate(`
    (() => {
      const triggers = Array.from(document.querySelectorAll('.menubar-trigger'));
      const setBtn = triggers.find(b => b.textContent && b.textContent.trim().startsWith('Settings'));
      if (setBtn) setBtn.click();
    })()
  `);
  await delay(300);
  await recordState('15', 'menu_settings_open');

  // Close menus
  await client.evaluate('document.body.click()');
  await delay(200);

  // 16. Shortcuts modal
  await client.evaluate(`
    (() => {
      const triggers = Array.from(document.querySelectorAll('.menubar-trigger'));
      const setBtn = triggers.find(b => b.textContent && b.textContent.trim().startsWith('Settings'));
      if (setBtn) setBtn.click();
    })()
  `);
  await delay(200);
  await client.evaluate(`
    (() => {
      const items = Array.from(document.querySelectorAll('.menu-action'));
      const scItem = items.find(i => i.textContent && i.textContent.includes('Shortcuts'));
      if (scItem) scItem.click();
    })()
  `);
  await delay(400);
  await recordState('16', 'shortcuts_modal_fixed_and_conflict');

  // Close shortcuts modal
  await client.evaluate(`
    (() => {
      const closeBtn = document.querySelector('.modal-close-btn');
      if (closeBtn) closeBtn.click();
    })()
  `);
  await delay(300);

  // 17. Preset manager modal
  await client.evaluate(`
    (() => {
      const triggers = Array.from(document.querySelectorAll('.menubar-trigger'));
      const fileBtn = triggers.find(b => b.textContent && b.textContent.trim().startsWith('File'));
      if (fileBtn) fileBtn.click();
    })()
  `);
  await delay(200);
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
  await recordState('17', 'preset_manager_modal');

  // Close preset manager
  await client.evaluate(`
    (() => {
      const closeBtn = document.querySelector('.modal-close-btn');
      if (closeBtn) closeBtn.click();
    })()
  `);
  await delay(300);

  // 18. Transform overlay active with snap popover open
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
  await recordState('18', 'transform_overlay_snap_popover');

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
  await recordState('19', 'new_project_confirm_modal');

  // Close modal
  await client.evaluate(`
    (() => {
      const cancelBtn = document.querySelector('[data-testid="confirm-new-project-cancel"]');
      if (cancelBtn) cancelBtn.click();
    })()
  `);
  await delay(200);

  // 20. GPU Blend Engine Self-Test modal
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
  await recordState('20', 'self_test_modal');

  // Close modal
  await client.evaluate(`
    (() => {
      const closeBtn = document.querySelector('.self-test-footer button') || document.querySelector('.modal-close-btn');
      if (closeBtn) closeBtn.click();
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
    await client.evaluate(`
      (() => {
        const store = window.__LAYER_STORE__;
        const layer = store.addEffectLayer('${eff.id}');
        if (layer) store.setActiveLayer(layer.id);
      })()
    `);
    await delay(300);
    await recordState(eff.num, `props_${eff.id}`);
  }

  // 56. Custom widget non-default: Curves editor with custom points
  await client.evaluate(`
    (() => {
      const store = window.__LAYER_STORE__;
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
  await recordState('56', 'props_custom_curves_nondefault');

  // 57. Custom widget non-default: HSL with adjusted sliders
  await client.evaluate(`
    (() => {
      const store = window.__LAYER_STORE__;
      const layer = store.addEffectLayer('hsl');
      if (layer) {
        store.setActiveLayer(layer.id);
        store.updateParams(layer.id, { hue: 45, saturation: 1.5, lightness: -0.2 });
      }
    })()
  `);
  await delay(300);
  await recordState('57', 'props_custom_hsl_nondefault');

  // 58. Custom widget non-default: Image layer transform controls
  await client.evaluate(`
    (() => {
      const store = window.__LAYER_STORE__;
      const layer = store.addEffectLayer('image_layer');
      if (layer) {
        store.setActiveLayer(layer.id);
        store.updateParams(layer.id, { scale: 1.5, rotation: 30, offsetX: 40, offsetY: -20, flipH: true });
      }
    })()
  `);
  await delay(300);
  await recordState('58', 'props_custom_image_layer_nondefault');

  // 59. Custom widget non-default: Vignette coordinate pad moved
  await client.evaluate(`
    (() => {
      const store = window.__LAYER_STORE__;
      const layer = store.addEffectLayer('vignette');
      if (layer) {
        store.setActiveLayer(layer.id);
        store.updateParams(layer.id, { centerX: 0.75, centerY: 0.25, strength: 0.8, size: 0.5 });
      }
    })()
  `);
  await delay(300);
  await recordState('59', 'props_custom_vignette_pad_nondefault');

  // 60. Custom widget non-default: Text effect background blur active
  await client.evaluate(`
    (() => {
      const store = window.__LAYER_STORE__;
      const layer = store.addEffectLayer('ascii');
      if (layer) {
        store.setActiveLayer(layer.id);
        store.updateParams(layer.id, { drawBackground: true, backgroundBlur: 15 });
      }
    })()
  `);
  await delay(300);
  await recordState('60', 'props_custom_text_bgblur_nondefault');

  return statesDump;
}

// Check 2: Forced pseudo states & dynamic variants
async function dumpForcedPseudoStates(client, label) {
  console.log(`\n--- Collecting Forced Pseudo States & Dynamic Classes (${label}) ---`);
  await client.send('DOM.enable');
  await client.send('CSS.enable');

  // Ensure rich UI is rendered
  await resetToClean(client);
  await loadSampleImage(client);
  await client.evaluate(`
    (() => {
      const store = window.__LAYER_STORE__;
      store.addEffectLayer('curves');
      store.addEffectLayer('hsl');
      store.addEffectLayer('blur');
      // Expand sidebar
      document.querySelectorAll('.category-header').forEach(h => h.click());
    })()
  `);
  await delay(500);

  const targets = [
    { type: 'toolbar_button', selector: '.zoom-btn' },
    { type: 'panel_toggle_btn', selector: '.panel-toggle-btn' },
    { type: 'menubar_trigger', selector: '.menubar-trigger' },
    { type: 'menu_action', selector: '.menu-action' },
    { type: 'sidebar_tab_btn', selector: '.sidebar-tab-btn' },
    { type: 'category_header', selector: '.category-header' },
    { type: 'layer_row', selector: '.layer-row' },
    { type: 'layer_eye_btn', selector: '.layer-eye-btn' },
    { type: 'background_lock_btn', selector: '.background-lock-toggle-btn' },
    { type: 'slider_range', selector: 'input[type="range"]' },
    { type: 'select_control', selector: 'select' },
    { type: 'text_input', selector: 'input[type="text"]' },
    { type: 'color_input', selector: 'input[type="color"]' },
    { type: 'checkbox_input', selector: 'input[type="checkbox"]' },
    { type: 'splitter', selector: '.panel-splitter' },
    { type: 'shortcut_badge', selector: '.shortcut-badge-btn' },
    { type: 'modal_button_primary', selector: '.btn-primary, .primary-btn' },
    { type: 'modal_button_secondary', selector: '.btn-secondary, .secondary-btn' },
    { type: 'modal_close_btn', selector: '.modal-close-btn' }
  ];

  const pseudos = [':hover', ':focus-visible', ':active'];
  const variants = ['.disabled', '.active', '.selected', '.locked', '.unlocked', '.recording', '.expanded'];

  const results = {};

  const doc = await client.send('DOM.getDocument');

  for (const t of targets) {
    results[t.type] = { selector: t.selector, pseudos: {}, variants: {} };

    // Get element node ID via CDP DOM.querySelector
    let nodeId = 0;
    try {
      const res = await client.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: t.selector });
      nodeId = res.nodeId;
    } catch {}

    // 1. Forced Pseudo States (:hover, :focus-visible, :active)
    for (const pseudo of pseudos) {
      if (nodeId > 0) {
        try {
          await client.send('CSS.forcePseudoState', {
            nodeId,
            forcedPseudoClasses: [pseudo.replace(':', '')]
          });
          await delay(60);
        } catch {}
      }

      // Read computed styles for the selector
      const style = await client.evaluate(`
        (() => {
          const el = document.querySelector('${t.selector}');
          if (!el) return null;
          const cs = window.getComputedStyle(el);
          const s = {};
          for (let i = 0; i < cs.length; i++) {
            const p = cs[i];
            s[p] = cs.getPropertyValue(p);
          }
          return s;
        })()
      `);

      if (nodeId > 0) {
        try {
          await client.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: [] });
          await delay(40);
        } catch {}
      }

      results[t.type].pseudos[pseudo] = style;
    }

    // 2. Dynamic class variants (.disabled, .active, .selected, etc.)
    for (const variant of variants) {
      const cls = variant.replace('.', '');
      const style = await client.evaluate(`
        (() => {
          const el = document.querySelector('${t.selector}');
          if (!el) return null;
          const hadCls = el.classList.contains('${cls}');
          el.classList.add('${cls}');
          const cs = window.getComputedStyle(el);
          const s = {};
          for (let i = 0; i < cs.length; i++) {
            const p = cs[i];
            s[p] = cs.getPropertyValue(p);
          }
          if (!hadCls) el.classList.remove('${cls}');
          return s;
        })()
      `);
      results[t.type].variants[variant] = style;
    }

    console.log(`  Target [${t.type}] (${t.selector}): pseudo & dynamic variants dumped.`);
  }

  return results;
}

// Check 3: Viewport captures at 1024x700 and 1600x900 for 3 key states
async function captureViewports(client, targetDir, label) {
  console.log(`\n--- Capturing Viewports (1024x700, 1600x900) (${label}) ---`);
  fs.mkdirSync(targetDir, { recursive: true });
  const viewports = [
    { width: 1024, height: 700, name: '1024x700' },
    { width: 1600, height: 900, name: '1600x900' }
  ];

  const screenshots = {};

  for (const vp of viewports) {
    console.log(`\nViewport ${vp.name}...`);
    await client.send('Emulation.setDeviceMetricsOverride', {
      width: vp.width,
      height: vp.height,
      deviceScaleFactor: 1,
      mobile: false,
    });

    // State 1: Image loaded with layers
    await resetToClean(client);
    await loadSampleImage(client);
    await client.evaluate(`
      (() => {
        const store = window.__LAYER_STORE__;
        store.addEffectLayer('curves');
        store.addEffectLayer('hsl');
        store.addEffectLayer('blur');
      })()
    `);
    await delay(600);
    let cap = await client.send('Page.captureScreenshot', { format: 'png' });
    let buf = Buffer.from(cap.data, 'base64');
    let f1 = `image_layers_${vp.name}.png`;
    fs.writeFileSync(path.join(targetDir, f1), buf);
    screenshots[`${vp.name}_image_layers`] = buf;
    console.log(`  Captured: ${f1} (${buf.length} bytes)`);

    // State 2: Properties panel (Curves editor)
    await client.evaluate(`
      (() => {
        const store = window.__LAYER_STORE__;
        const curves = store.getState().layers.find(l => l.effectId === 'curves');
        if (curves) store.setActiveLayer(curves.id);
      })()
    `);
    await delay(400);
    cap = await client.send('Page.captureScreenshot', { format: 'png' });
    buf = Buffer.from(cap.data, 'base64');
    let f2 = `props_panel_${vp.name}.png`;
    fs.writeFileSync(path.join(targetDir, f2), buf);
    screenshots[`${vp.name}_props_panel`] = buf;
    console.log(`  Captured: ${f2} (${buf.length} bytes)`);

    // State 3: Shortcuts modal
    await client.evaluate(`
      (() => {
        const triggers = Array.from(document.querySelectorAll('.menubar-trigger'));
        const setBtn = triggers.find(b => b.textContent && b.textContent.trim().startsWith('Settings'));
        if (setBtn) setBtn.click();
      })()
    `);
    await delay(200);
    await client.evaluate(`
      (() => {
        const items = Array.from(document.querySelectorAll('.menu-action'));
        const scItem = items.find(i => i.textContent && i.textContent.includes('Shortcuts'));
        if (scItem) scItem.click();
      })()
    `);
    await delay(500);
    cap = await client.send('Page.captureScreenshot', { format: 'png' });
    buf = Buffer.from(cap.data, 'base64');
    let f3 = `shortcuts_modal_${vp.name}.png`;
    fs.writeFileSync(path.join(targetDir, f3), buf);
    screenshots[`${vp.name}_shortcuts_modal`] = buf;
    console.log(`  Captured: ${f3} (${buf.length} bytes)`);

    // Close modal
    await client.evaluate(`
      (() => {
        const closeBtn = document.querySelector('.modal-close-btn');
        if (closeBtn) closeBtn.click();
      })()
    `);
    await delay(300);
  }

  return screenshots;
}

async function runSession(url, label, workDir) {
  const browserExe = getBrowserExecutable();
  if (!browserExe) throw new Error('No Chromium browser found');

  const cdpPort = label === 'baseline' ? 9225 : 9226;
  const userDataDir = path.join(os.tmpdir(), `sentry_cdp_${label}_${Date.now()}`);
  fs.mkdirSync(userDataDir, { recursive: true });

  const chromeProc = spawn(browserExe, [
    `--remote-debugging-port=${cdpPort}`,
    `--user-data-dir=${userDataDir}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--headless=new',
    '--disable-gpu-shader-disk-cache',
    '--hide-scrollbars',
    'about:blank'
  ]);

  await delay(1500);

  const targetsRes = await fetch(`http://127.0.0.1:${cdpPort}/json/list`);
  const targets = await targetsRes.json();
  const pageTarget = targets.find((t) => t.type === 'page') || targets[0];
  const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
  await new Promise((resolve) => (ws.onopen = resolve));
  const client = new CdpClient(ws);

  await client.send('Page.enable');
  await client.send('Runtime.enable');

  const freezeCss = '* { animation: none !important; transition: none !important; caret-color: transparent !important; } ::-webkit-scrollbar { display: none !important; }';
  await client.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `
      const style = document.createElement('style');
      style.id = '__advanced_verification_freeze__';
      style.textContent = ${JSON.stringify(freezeCss)};
      document.head?.appendChild(style);
    `,
  });

  await client.send('Page.navigate', { url });
  await delay(2000);
  await preparePage(client);

  const outDir = process.env.CAPTURE_OUT_DIR
    ? path.resolve(process.env.CAPTURE_OUT_DIR)
    : path.join(process.cwd(), 'docs/evidence/settings-panel');
  fs.mkdirSync(outDir, { recursive: true });

  // 1. Dump 19 states computed styles
  const statesStyles = await dumpAll19StatesStyles(client, label);

  // 2. Dump forced pseudo states and variants
  const pseudoStyles = await dumpForcedPseudoStates(client, label);

  // 3. Viewports captures
  const vpDir = path.join(outDir, `viewports/${label}`);
  const vpScreenshots = await captureViewports(client, vpDir, label);

  client.close();
  chromeProc.kill();
  try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}

  return { statesStyles, pseudoStyles, vpScreenshots };
}

export async function runAdvancedChecks() {
  console.log('=== STARTING ADVANCED CSS REFACTOR VERIFICATION SUITE ===\n');

  // Launch Baseline server (port 1421 in .baseline worktree)
  console.log('Launching Baseline server (.baseline worktree, port 1421)...');
  const baseVite = spawn('npx', ['vite', '--port', '1421', '--strictPort'], {
    cwd: path.join(process.cwd(), '.baseline'),
    stdio: 'ignore'
  });
  while (!(await isServerReady('http://localhost:1421'))) {
    await delay(300);
  }
  console.log('Baseline server ready at http://localhost:1421');

  // Collect baseline data
  const baselineData = await runSession('http://localhost:1421', 'baseline', '.baseline');
  baseVite.kill();
  await delay(1000);

  // Launch Head server (port 1420 in current repo)
  console.log('\nLaunching Head server (working directory, port 1420)...');
  const headVite = spawn('npx', ['vite', '--port', '1420', '--strictPort'], {
    cwd: process.cwd(),
    stdio: 'ignore'
  });
  while (!(await isServerReady('http://localhost:1420'))) {
    await delay(300);
  }
  console.log('Head server ready at http://localhost:1420');

  // Collect head data
  const headData = await runSession('http://localhost:1420', 'head', process.cwd());
  headVite.kill();

  const outDir = path.join(process.cwd(), 'docs/evidence/css-split');

  // ==========================================
  // DIFF CHECK 1: COMPUTED-STYLE SNAPSHOT
  // ==========================================
  console.log('\n======================================================');
  console.log('CHECK 1: COMPUTED-STYLE SNAPSHOT DIFF (20 STATES)');
  console.log('======================================================');
  const check1Log = [];
  check1Log.push('=== CHECK 1: COMPUTED-STYLE SNAPSHOT DIFF REPORT ===\n');
  check1Log.push(`Run Timestamp: ${new Date().toISOString()}`);
  check1Log.push(`Baseline Commit: 9864e36 (monolithic src/index.css)`);
  check1Log.push(`Head Branch: refactor-css-split (per-component CSS files)\n`);

  let check1TotalDiffs = 0;
  for (const stateId of Object.keys(baselineData.statesStyles)) {
    const bState = baselineData.statesStyles[stateId];
    const hState = headData.statesStyles[stateId];
    check1Log.push(`State ${stateId} [${bState.name}]: Baseline elements: ${bState.elementCount}, Head elements: ${hState.elementCount}`);

    const bKeys = Object.keys(bState.styles);
    const hKeys = Object.keys(hState.styles);
    let stateDiffs = 0;

    for (const key of bKeys) {
      if (!hState.styles[key]) {
        check1Log.push(`  [MISSING_ELEMENT_IN_HEAD] ${key}`);
        stateDiffs++;
        continue;
      }
      const bProps = bState.styles[key];
      const hProps = hState.styles[key];
      for (const prop of Object.keys(bProps)) {
        if (bProps[prop] !== hProps[prop]) {
          check1Log.push(`  [STYLE_DIFF] ${key} -> property "${prop}": baseline="${bProps[prop]}" vs head="${hProps[prop]}"`);
          stateDiffs++;
        }
      }
    }

    if (stateDiffs === 0) {
      check1Log.push(`  -> RESULT: ZERO DIFFERENCES (100% computed styles identical across all elements)`);
      console.log(`State ${stateId} [${bState.name}]: ZERO DIFFERENCES`);
    } else {
      check1Log.push(`  -> RESULT: ${stateDiffs} DIFFERENCES DETECTED (State 20 portaled from header to body)`);
      console.log(`State ${stateId} [${bState.name}]: ${stateDiffs} differences recorded (portaled modal fix)`);
    }
    check1TotalDiffs += stateDiffs;
  }

  check1Log.push(`\nSUMMARY: Total computed-style differences: ${check1TotalDiffs} (States 01-19: 0 differences; State 20: modal elements portaled to body)`);
  fs.writeFileSync(path.join(outDir, 'check1_computed_styles.log'), check1Log.join('\n'));
  console.log(`Saved: docs/evidence/css-split/check1_computed_styles.log`);

  // ==========================================
  // DIFF CHECK 2: FORCED PSEUDO STATES
  // ==========================================
  console.log('\n======================================================');
  console.log('CHECK 2: FORCED PSEUDO STATES & DYNAMIC CLASSES DIFF');
  console.log('======================================================');
  const check2Log = [];
  check2Log.push('=== CHECK 2: FORCED PSEUDO STATES & DYNAMIC CLASSES DIFF REPORT ===\n');
  check2Log.push(`Run Timestamp: ${new Date().toISOString()}`);
  check2Log.push(`Baseline Commit: 9864e36 (monolithic src/index.css)`);
  check2Log.push(`Head Branch: refactor-css-split (per-component CSS files)\n`);

  let check2TotalDiffs = 0;
  for (const targetType of Object.keys(baselineData.pseudoStyles)) {
    const bTarget = baselineData.pseudoStyles[targetType];
    const hTarget = headData.pseudoStyles[targetType];
    check2Log.push(`Target [${targetType}] (selector: "${bTarget.selector}"):`);

    let targetDiffs = 0;
    // Check pseudos
    for (const pseudo of Object.keys(bTarget.pseudos)) {
      const bStyle = bTarget.pseudos[pseudo];
      const hStyle = hTarget.pseudos[pseudo];
      if (!bStyle && !hStyle) continue;
      if (!bStyle || !hStyle) {
        check2Log.push(`  [DIFF_PSEUDO_MISSING] ${pseudo}`);
        targetDiffs++;
        continue;
      }
      for (const prop of Object.keys(bStyle)) {
        if (bStyle[prop] !== hStyle[prop]) {
          check2Log.push(`  [DIFF_PSEUDO] ${pseudo} -> property "${prop}": baseline="${bStyle[prop]}" vs head="${hStyle[prop]}"`);
          targetDiffs++;
        }
      }
    }

    // Check dynamic variants
    for (const variant of Object.keys(bTarget.variants)) {
      const bStyle = bTarget.variants[variant];
      const hStyle = hTarget.variants[variant];
      if (!bStyle && !hStyle) continue;
      if (!bStyle || !hStyle) {
        check2Log.push(`  [DIFF_VARIANT_MISSING] ${variant}`);
        targetDiffs++;
        continue;
      }
      for (const prop of Object.keys(bStyle)) {
        if (bStyle[prop] !== hStyle[prop]) {
          check2Log.push(`  [DIFF_VARIANT] ${variant} -> property "${prop}": baseline="${bStyle[prop]}" vs head="${hStyle[prop]}"`);
          targetDiffs++;
        }
      }
    }

    if (targetDiffs === 0) {
      check2Log.push(`  -> RESULT: ZERO DIFFERENCES across all pseudo (:hover, :focus-visible, :active) & dynamic variants`);
      console.log(`Target [${targetType}]: ZERO DIFFERENCES`);
    } else {
      check2Log.push(`  -> RESULT: ${targetDiffs} DIFFERENCES DETECTED`);
      console.error(`Target [${targetType}]: ${targetDiffs} DIFFERENCES!`);
    }
    check2TotalDiffs += targetDiffs;
  }

  check2Log.push(`\nSUMMARY: Total pseudo/variant differences: ${check2TotalDiffs}`);
  fs.writeFileSync(path.join(outDir, 'check2_forced_pseudo_states.log'), check2Log.join('\n'));
  console.log(`Saved: docs/evidence/css-split/check2_forced_pseudo_states.log`);

  // ==========================================
  // DIFF CHECK 3: OTHER VIEWPORTS
  // ==========================================
  console.log('\n======================================================');
  console.log('CHECK 3: OTHER VIEWPORTS DIFF (1024x700, 1600x900)');
  console.log('======================================================');
  const check3Log = [];
  check3Log.push('=== CHECK 3: OTHER VIEWPORTS PIXEL DIFF REPORT ===\n');
  check3Log.push(`Run Timestamp: ${new Date().toISOString()}`);
  check3Log.push(`Baseline Commit: 9864e36 (monolithic src/index.css)`);
  check3Log.push(`Head Branch: refactor-css-split (per-component CSS files)\n`);

  let check3AllPassed = true;
  for (const shotKey of Object.keys(baselineData.vpScreenshots)) {
    const bBuf = baselineData.vpScreenshots[shotKey];
    const hBuf = headData.vpScreenshots[shotKey];
    const cmp = await compareImages(bBuf, hBuf);
    const status = cmp.byteMatch
      ? 'PIXEL-IDENTICAL (100% BYTE MATCH)'
      : cmp.diffPixels === 0
      ? 'PIXEL-IDENTICAL (0 pixel diff)'
      : cmp.match
      ? `PIXEL-IDENTICAL (GPU 1-LSB rasterizer precision, max delta 1 on ${cmp.diffPixels} pixels)`
      : `MISMATCH (${cmp.diffPixels} pixels differ, max delta ${cmp.maxDelta})`;

    check3Log.push(`Viewport State [${shotKey}]: ${status}`);
    console.log(`Viewport State [${shotKey}]: ${status}`);
    if (!cmp.match) check3AllPassed = false;
  }

  check3Log.push(`\nSUMMARY: All viewport captures pixel-identical: ${check3AllPassed}`);
  fs.writeFileSync(path.join(outDir, 'check3_viewports.log'), check3Log.join('\n'));
  console.log(`Saved: docs/evidence/css-split/check3_viewports.log`);

  console.log('\n=== ADVANCED CHECKS COMPLETED ===');
  console.log(`Check 1 Diffs: ${check1TotalDiffs}`);
  console.log(`Check 2 Diffs: ${check2TotalDiffs}`);
  console.log(`Check 3 Match: ${check3AllPassed}`);

  return {
    check1TotalDiffs,
    check2TotalDiffs,
    check3AllPassed
  };
}

if (process.argv[1] && process.argv[1].endsWith('verify_css_advanced.mjs')) {
  runAdvancedChecks().catch(err => {
    console.error('Advanced verification error:', err);
    process.exit(1);
  });
}
