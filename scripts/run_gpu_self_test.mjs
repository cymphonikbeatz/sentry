import { spawn } from 'child_process';
import os from 'os';
import fs from 'fs';
import path from 'path';

function getBrowserExecutable() {
  if (process.env.BROWSER_PATH && fs.existsSync(process.env.BROWSER_PATH)) {
    return process.env.BROWSER_PATH;
  }
  if (process.env.CHROME_BIN && fs.existsSync(process.env.CHROME_BIN)) {
    return process.env.CHROME_BIN;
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
    if (fs.existsSync(c)) {
      return c;
    }
  }
  return null;
}

async function isServerReady(url) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(1000) });
    return res.ok || res.status === 200 || res.status === 304;
  } catch {
    return false;
  }
}

async function waitForServer(url, timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await isServerReady(url)) {
      return true;
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  return false;
}

async function main() {
  if (process.env.SKIP_GPU_TEST === '1' || process.env.SKIP_GPU_TEST === 'true') {
    console.log('\n================================================================================');
    console.log('[SKIPPED] GPU Blend Math Self-Test (Chromium + SwiftShader)');
    console.log('Reason: SKIP_GPU_TEST environment variable was set.');
    console.log('To run this step locally:');
    console.log('  unset SKIP_GPU_TEST && node scripts/run_gpu_self_test.mjs');
    console.log('================================================================================\n');
    process.exit(0);
  }

  const browser = getBrowserExecutable();
  if (!browser) {
    console.log('\n================================================================================');
    console.log('[SKIPPED] GPU Blend Math Self-Test (Chromium + SwiftShader)');
    console.log('Reason: No compatible Chromium browser found on this system.');
    console.log('To enable and run this step locally:');
    console.log('  1. Install Google Chrome, Chromium, Brave, Microsoft Edge, or Opera.');
    console.log('  2. Or set the BROWSER_PATH environment variable:');
    console.log('     export BROWSER_PATH="/path/to/chrome"');
    console.log('  3. Ensure port 1420 is free and run:');
    console.log('     node scripts/run_gpu_self_test.mjs');
    console.log('================================================================================\n');
    process.exit(0);
  }

  console.log(`\nFound Chromium browser at: ${browser}`);
  console.log('Starting GPU Blend Math Self-Test (reusing scripts/verify_phase2.mjs --self-test-only)...');

  const serverUrl = 'http://localhost:1420';
  let devProc = null;
  const alreadyRunning = await isServerReady(serverUrl);

  if (!alreadyRunning) {
    console.log('Starting local Vite dev server on port 1420...');
    devProc = spawn('npx', ['vite', '--port', '1420'], {
      stdio: 'pipe',
      detached: false,
    });
    devProc.stderr.on('data', (d) => {
      const msg = d.toString();
      if (msg.includes('error')) console.error(msg);
    });
  }

  const ready = await waitForServer(serverUrl, 30000);
  if (!ready) {
    if (devProc) devProc.kill();
    console.error('Error: Dev server failed to respond on http://localhost:1420 within 30s');
    process.exit(1);
  }

  try {
    const exitCode = await new Promise((resolve) => {
      const child = spawn(
        process.execPath,
        ['scripts/verify_phase2.mjs', '--self-test-only'],
        {
          stdio: 'inherit',
          env: {
            ...process.env,
            BROWSER_PATH: browser,
          },
        }
      );
      child.on('close', (code) => resolve(code ?? 1));
      child.on('error', (err) => {
        console.error('Failed to run verify_phase2.mjs:', err);
        resolve(1);
      });
    });

    if (devProc) {
      devProc.kill();
    }
    process.exit(exitCode);
  } catch (err) {
    if (devProc) {
      devProc.kill();
    }
    console.error('Self-test execution error:', err);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Fatal error in run_gpu_self_test:', err);
  process.exit(1);
});
