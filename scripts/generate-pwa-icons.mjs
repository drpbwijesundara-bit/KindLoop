import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    raw[y * stride] = 0; // filter none
    rgba.copy(raw, y * stride + 1, y * width * 4, (y + 1) * width * 4);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idat),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function blendPixel(buf, width, height, x, y, r, g, b, a) {
  if (x < 0 || y < 0 || x >= width || y >= height || a <= 0) return;
  const idx = (y * width + x) * 4;
  const srcA = a / 255;
  const dstA = buf[idx + 3] / 255;
  const outA = srcA + dstA * (1 - srcA);
  if (outA <= 0) return;
  buf[idx] = Math.round((r * srcA + buf[idx] * dstA * (1 - srcA)) / outA);
  buf[idx + 1] = Math.round((g * srcA + buf[idx + 1] * dstA * (1 - srcA)) / outA);
  buf[idx + 2] = Math.round((b * srcA + buf[idx + 2] * dstA * (1 - srcA)) / outA);
  buf[idx + 3] = Math.round(outA * 255);
}

function drawCircle(buf, w, h, cx, cy, radius, r, g, b, alpha = 255) {
  const minX = Math.max(0, Math.floor(cx - radius - 2));
  const maxX = Math.min(w - 1, Math.ceil(cx + radius + 2));
  const minY = Math.max(0, Math.floor(cy - radius - 2));
  const maxY = Math.min(h - 1, Math.ceil(cy + radius + 2));
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const dist = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      const cov = Math.max(0, Math.min(1, radius + 0.7 - dist));
      if (cov > 0) blendPixel(buf, w, h, x, y, r, g, b, Math.round(alpha * cov));
    }
  }
}

function drawCapsule(buf, w, h, x1, y1, x2, y2, radius, r, g, b) {
  const minX = Math.max(0, Math.floor(Math.min(x1, x2) - radius - 2));
  const maxX = Math.min(w - 1, Math.ceil(Math.max(x1, x2) + radius + 2));
  const minY = Math.max(0, Math.floor(Math.min(y1, y2) - radius - 2));
  const maxY = Math.min(h - 1, Math.ceil(Math.max(y1, y2) + radius + 2));
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy || 1;
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const t = Math.max(0, Math.min(1, ((x + 0.5 - x1) * dx + (y + 0.5 - y1) * dy) / lenSq));
      const px = x1 + t * dx;
      const py = y1 + t * dy;
      const dist = Math.hypot(x + 0.5 - px, y + 0.5 - py);
      const cov = Math.max(0, Math.min(1, radius + 0.7 - dist));
      if (cov > 0) blendPixel(buf, w, h, x, y, r, g, b, Math.round(255 * cov));
    }
  }
}

function renderGroveIcon(size, maskable) {
  const buf = Buffer.alloc(size * size * 4);
  // Fill botanical forest green background (#1F6B4B)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      if (maskable) {
        buf[idx] = 0x1f;
        buf[idx + 1] = 0x6b;
        buf[idx + 2] = 0x4b;
        buf[idx + 3] = 255;
      } else {
        // Rounded square corner distance
        const rad = size * 0.22;
        const dx = Math.max(rad - x - 0.5, 0, x + 0.5 - (size - rad));
        const dy = Math.max(rad - y - 0.5, 0, y + 0.5 - (size - rad));
        const d = Math.hypot(dx, dy);
        const cov = Math.max(0, Math.min(1, rad + 0.7 - d));
        buf[idx] = 0x1f;
        buf[idx + 1] = 0x6b;
        buf[idx + 2] = 0x4b;
        buf[idx + 3] = Math.round(cov * 255);
      }
    }
  }

  // Safe zone scaling: maskable uses 0.72 inner scale centered, standard uses 0.92
  const scale = maskable ? 0.72 : 0.92;
  const s = (v) => size * (0.5 + (v - 0.5) * scale);

  // Ground arc
  drawCapsule(buf, size, size, s(0.32), s(0.81), s(0.68), s(0.81), size * 0.013 * scale, 154, 227, 186);

  // Trunk & main branches (#FBFBF8)
  drawCapsule(buf, size, size, s(0.5), s(0.80), s(0.5), s(0.41), size * 0.025 * scale, 251, 251, 248);
  drawCapsule(buf, size, size, s(0.5), s(0.58), s(0.34), s(0.40), size * 0.019 * scale, 251, 251, 248);
  drawCapsule(buf, size, size, s(0.5), s(0.52), s(0.66), s(0.36), size * 0.019 * scale, 251, 251, 248);

  // Canopy leaves
  drawCircle(buf, size, size, s(0.41), s(0.25), size * 0.055 * scale, 184, 238, 208);
  drawCircle(buf, size, size, s(0.59), s(0.25), size * 0.050 * scale, 184, 238, 208);
  drawCircle(buf, size, size, s(0.32), s(0.38), size * 0.072 * scale, 154, 227, 186);
  drawCircle(buf, size, size, s(0.68), s(0.34), size * 0.076 * scale, 154, 227, 186);
  drawCircle(buf, size, size, s(0.50), s(0.29), size * 0.092 * scale, 111, 209, 158);

  // Golden Full Circle blossom near trunk (#E6AD3E)
  drawCircle(buf, size, size, s(0.50), s(0.62), size * 0.036 * scale, 230, 173, 62);

  return encodePng(size, size, buf);
}

const outDir = path.resolve(process.cwd(), 'public');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'apple-touch-icon.png'), renderGroveIcon(180, false));
fs.writeFileSync(path.join(outDir, 'pwa-192x192.png'), renderGroveIcon(192, false));
fs.writeFileSync(path.join(outDir, 'pwa-512x512.png'), renderGroveIcon(512, false));
fs.writeFileSync(path.join(outDir, 'pwa-maskable-512x512.png'), renderGroveIcon(512, true));
console.log('Generated PWA PNG icons in public/');
