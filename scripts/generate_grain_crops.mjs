import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

/**
 * Minimal CRC32 implementation for PNG chunks
 */
function crc32(buf) {
  let table = crc32.table;
  if (!table) {
    table = crc32.table = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) {
        c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      }
      table[i] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = table[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * Encodes raw RGBA buffer into PNG Buffer using Node.js zlib
 */
function encodePng(width, height, rgbaBuffer) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  // IHDR chunk
  const ihdrData = Buffer.alloc(13);
  ihdrData.writeUInt32BE(width, 0);
  ihdrData.writeUInt32BE(height, 4);
  ihdrData[8] = 8; // 8-bit
  ihdrData[9] = 6; // RGBA
  ihdrData[10] = 0;
  ihdrData[11] = 0;
  ihdrData[12] = 0;

  const ihdrChunk = createChunk('IHDR', ihdrData);

  // Scanlines with filter byte 0 (None)
  const rowBytes = width * 4;
  const filtered = Buffer.alloc(height * (rowBytes + 1));
  for (let y = 0; y < height; y++) {
    filtered[y * (rowBytes + 1)] = 0; // Filter: None
    rgbaBuffer.copy(filtered, y * (rowBytes + 1) + 1, y * rowBytes, (y + 1) * rowBytes);
  }

  const compressed = zlib.deflateSync(filtered, { level: 9 });
  const idatChunk = createChunk('IDAT', compressed);
  const iendChunk = createChunk('IEND', Buffer.alloc(0));

  return Buffer.concat([signature, ihdrChunk, idatChunk, iendChunk]);
}

function createChunk(type, data) {
  const len = data.length;
  const buf = Buffer.alloc(8 + len + 4);
  buf.writeUInt32BE(len, 0);
  buf.write(type, 4, 4, 'ascii');
  data.copy(buf, 8);
  const crc = crc32(buf.subarray(4, 8 + len));
  buf.writeUInt32BE(crc, 8 + len);
  return buf;
}

// PCG integer hash (uint)
function pcgHash(x, y, seed) {
  let state = (Math.imul(x >>> 0, 747796405) + Math.imul(y >>> 0, 2891336453) + Math.imul(seed >>> 0, 1013904223) + 2891336453) >>> 0;
  let word = (Math.imul(((state >>> ((state >>> 28) + 4)) ^ state) >>> 0, 277803737)) >>> 0;
  return ((word >>> 22) ^ word) >>> 0;
}

function uintToFloat(m) {
  return (m >>> 0) * (1.0 / 4294967296.0);
}

function gaussian(u, v, cellSize, seed) {
  const cx = Math.floor(u / cellSize) >>> 0;
  const cy = Math.floor(v / cellSize) >>> 0;
  const u1 = Math.max(0.000001, uintToFloat(pcgHash(cx, cy, seed)));
  const u2 = uintToFloat(pcgHash((cx + 1917) >>> 0, (cy + 3783) >>> 0, seed));
  return Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(6.28318530718 * u2);
}

// Old Single-Pass Flat Grain
function evaluateOldGrain(u, v, baseLum) {
  const cellSize = 0.003;
  const g = gaussian(u, v, cellSize, 1337);
  // Old flat response: mix(1.0, 4*lum*(1-lum), 0.5) -> still 50% in black and white!
  const midtoneWeight = 4.0 * baseLum * (1.0 - baseLum);
  const response = 0.5 + 0.5 * Math.max(0, Math.min(1, midtoneWeight));
  const delta = g * 0.5 * response * 0.25;
  const r = Math.max(0, Math.min(1, baseLum + delta));
  return [r, r, r]; // 100% monochrome
}

// New Multi-Octave Chromatic Midtone-Responsive Grain
function evaluateNewGrain(u, v, baseLum) {
  const cellSize = 0.003;
  // 1. Multi-octave luma
  const g0 = gaussian(u, v, cellSize, 1337);
  const g1 = gaussian(u, v, cellSize * 1.85, 1337 + 1013904223);
  const g2 = gaussian(u, v, cellSize * 3.40, 1337 + 2027808446);
  const lumaNoise = g0 * 0.58 + g1 * 0.28 + g2 * 0.14;

  // 2. Subtle per-channel chromatic micro-variation (15%)
  const gR = gaussian(u, v, cellSize * 1.15, 1337 + 3041712669);
  const gG = gaussian(u, v, cellSize * 1.15, 1337 + 4055616892);
  const gB = gaussian(u, v, cellSize * 1.15, 1337 + 5069521115);
  const totalR = lumaNoise * 0.85 + gR * 0.15;
  const totalG = lumaNoise * 0.85 + gG * 0.15;
  const totalB = lumaNoise * 0.85 + gB * 0.15;

  // 3. Film Luminance Response: cleanly suppresses deep shadows and blown highlights
  const shadowFactor = Math.max(0, Math.min(1, (baseLum - 0.01) / (0.22 - 0.01)));
  const highlightFactor = 1.0 - Math.max(0, Math.min(1, (baseLum - 0.78) / (0.99 - 0.78)));
  const filmCurve = shadowFactor * highlightFactor;
  const response = 0.2 + 0.8 * filmCurve; // dialed response

  const scale = 0.5 * response * 0.25;
  return [
    Math.max(0, Math.min(1, baseLum + totalR * scale)),
    Math.max(0, Math.min(1, baseLum + totalG * scale)),
    Math.max(0, Math.min(1, baseLum + totalB * scale)),
  ];
}

async function run() {
  console.log('Generating before & after grain crops at 200% magnification...');
  const baseW = 200;
  const baseH = 200;
  const zoom = 2; // 200% crop
  const cropW = baseW * zoom;
  const cropH = baseH * zoom;
  const margin = 10;
  const totalW = cropW * 2 + margin;
  const totalH = cropH;

  const buf = Buffer.alloc(totalW * totalH * 4, 0xff);

  for (let y = 0; y < cropH; y++) {
    const srcY = (y / zoom) / baseH;
    for (let x = 0; x < cropW; x++) {
      const srcX = (x / zoom) / baseW;
      // Linear luminance ramp across X: 0.0 (left shadow) -> 0.5 (midtones) -> 1.0 (right highlight)
      const baseLum = srcX;

      // Before (Left Panel)
      const [rOld, gOld, bOld] = evaluateOldGrain(srcX, srcY, baseLum);
      const idxOld = (y * totalW + x) * 4;
      buf[idxOld + 0] = Math.round(rOld * 255);
      buf[idxOld + 1] = Math.round(gOld * 255);
      buf[idxOld + 2] = Math.round(bOld * 255);
      buf[idxOld + 3] = 255;

      // After (Right Panel)
      const [rNew, gNew, bNew] = evaluateNewGrain(srcX, srcY, baseLum);
      const idxNew = (y * totalW + (cropW + margin + x)) * 4;
      buf[idxNew + 0] = Math.round(rNew * 255);
      buf[idxNew + 1] = Math.round(gNew * 255);
      buf[idxNew + 2] = Math.round(bNew * 255);
      buf[idxNew + 3] = 255;
    }

    // Divider line
    for (let m = 0; m < margin; m++) {
      const idxM = (y * totalW + (cropW + m)) * 4;
      buf[idxM + 0] = 0x1e;
      buf[idxM + 1] = 0x28;
      buf[idxM + 2] = 0x37;
      buf[idxM + 3] = 255;
    }
  }

  const pngBuffer = encodePng(totalW, totalH, buf);
  const outPath = path.join(process.cwd(), 'docs/parity/grain_upgrade_before_after.png');
  fs.writeFileSync(outPath, pngBuffer);
  console.log(`Saved 200% before/after crop to ${outPath} (${pngBuffer.length} bytes, ${totalW}x${totalH})`);
}

run().catch(console.error);
