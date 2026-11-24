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

async function main() {
  const browserBin = getBrowserExecutable();
  if (!browserBin) {
    console.error('No suitable browser found.');
    process.exit(1);
  }

  const chromeDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sentry-noise-'));
  const port = 9225;
  const chromeProc = spawn(
    browserBin,
    [
      `--remote-debugging-port=${port}`,
      '--headless=new',
      '--disable-gpu-vsync',
      '--no-first-run',
      '--no-default-browser-check',
      `--user-data-dir=${chromeDataDir}`,
      'about:blank',
    ],
    { stdio: 'ignore' }
  );

  let client = null;
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`);
      if (res.ok) {
        const list = await res.json();
        const page = list.find((p) => p.type === 'page');
        if (page && page.webSocketDebuggerUrl) {
          const ws = new WebSocket(page.webSocketDebuggerUrl);
          await new Promise((res, rej) => {
            ws.onopen = res;
            ws.onerror = rej;
          });
          client = new CdpClient(ws);
          break;
        }
      }
    } catch {
      await delay(250);
    }
  }

  if (!client) {
    chromeProc.kill();
    throw new Error('Failed to connect to browser CDP');
  }

  await client.send('Page.enable');

  try {
    const run1Dir = path.resolve('docs/evidence/settings-panel/rebaseline_run1');
    const run2Dir = path.resolve('docs/evidence/settings-panel/rebaseline_run2');
    const run3Dir = path.resolve('docs/evidence/settings-panel/rebaseline_run3');

    const files = fs.readdirSync(run1Dir).filter((f) => f.endsWith('.png')).sort();
    console.log(`Found ${files.length} states across runs 1, 2, and 3.`);

    async function compareBuffers(b1, b2) {
      if (b1.equals(b2)) {
        return { byteMatch: true, diffPixels: 0, maxDelta: 0, bbox: null };
      }
      const b1Str = b1.toString('base64');
      const b2Str = b2.toString('base64');
      const res = await client.evaluate(`
        (async () => {
          const load = (src) => new Promise((resolve) => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.src = src;
          });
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
            }
          }
          return { diffPixels, maxDelta, bbox: diffPixels > 0 ? { minX, maxX, minY, maxY } : null };
        })()
      `);
      return { byteMatch: false, diffPixels: res.diffPixels, maxDelta: res.maxDelta, bbox: res.bbox };
    }

    const byteIdenticalStates = [];
    const noiseStates = {};

    for (const file of files) {
      const b1 = fs.readFileSync(path.join(run1Dir, file));
      const b2 = fs.readFileSync(path.join(run2Dir, file));
      const b3 = fs.readFileSync(path.join(run3Dir, file));

      const isByteIdentical = b1.equals(b2) && b1.equals(b3) && b2.equals(b3);

      if (isByteIdentical) {
        byteIdenticalStates.push(file);
        console.log(`✓ ${file}: 100% BYTE-IDENTICAL across all 3 runs`);
      } else {
        const cmp12 = await compareBuffers(b1, b2);
        const cmp13 = await compareBuffers(b1, b3);
        const cmp23 = await compareBuffers(b2, b3);

        const diffPixelCounts = [cmp12.diffPixels, cmp13.diffPixels, cmp23.diffPixels].filter((p) => p > 0);
        const minDiffPixels = diffPixelCounts.length > 0 ? Math.min(...diffPixelCounts) : 0;
        const maxDiffPixels = Math.max(cmp12.diffPixels, cmp13.diffPixels, cmp23.diffPixels);
        const maxDelta = Math.max(cmp12.maxDelta, cmp13.maxDelta, cmp23.maxDelta);

        // Reference comparisons (vs Run 1 baseline)
        const vsRefDiffPixels = Math.max(cmp12.diffPixels, cmp13.diffPixels);
        const vsRefMaxDelta = Math.max(cmp12.maxDelta, cmp13.maxDelta);

        noiseStates[file] = {
          file,
          byteIdentical: false,
          maxDelta,
          minDiffPixels,
          maxDiffPixels,
          vsReference: {
            maxDiffPixels: vsRefDiffPixels,
            maxDelta: vsRefMaxDelta,
          },
          comparisons: {
            run1_vs_run2: cmp12,
            run1_vs_run3: cmp13,
            run2_vs_run3: cmp23,
          },
        };

        console.log(`~ ${file}: NOISE DETECTED (maxDelta: ${maxDelta}, diffPixels: ${minDiffPixels}-${maxDiffPixels})`);
      }
    }

    const output = {
      description: 'Recorded baseline noise characteristics across 3 independent capture runs. States not in this noise set MUST be byte-identical to the baseline reference.',
      referenceRun: 'run1',
      totalStates: files.length,
      byteIdenticalCount: byteIdenticalStates.length,
      noiseStateCount: Object.keys(noiseStates).length,
      byteIdenticalStates,
      noiseSet: noiseStates,
    };

    const outPath = path.resolve('docs/evidence/baseline-noise.json');
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, JSON.stringify(output, null, 2));
    console.log(`\nWritten noise set analysis to: ${outPath}`);
    console.log(`Byte-identical states: ${byteIdenticalStates.length}/${files.length}`);
    console.log(`Noise states: ${Object.keys(noiseStates).length}/${files.length}`);
  } finally {
    client.close();
    chromeProc.kill();
    try {
      fs.rmSync(chromeDataDir, { recursive: true, force: true });
    } catch {}
  }
}

main().catch((err) => {
  console.error('Analysis failed:', err);
  process.exit(1);
});
