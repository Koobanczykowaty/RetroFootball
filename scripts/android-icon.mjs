// Android app: launcher icons and the splash ball, generated from
// public/favicon.svg (plain 16x16 pixel rectangles) like the desktop
// icon, so no image files are kept in the repository. Each favicon
// pixel becomes an integer block, so the icons stay crisp pixel art.
// Runs as part of `npm run build:android`, before Gradle.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const RES = 'android/app/src/main/res';
const BG = [0x1a, 0x1a, 0x2e]; // the page background (index.html)

const svg = readFileSync('public/favicon.svg', 'utf8');
const attr = (tag, name) => Number(new RegExp(`${name}="([\\d.]+)"`).exec(tag)?.[1] ?? 0);
const rects = [];
for (const tag of svg.match(/<rect\b[^>]*>/g) ?? []) {
  const fill = /fill="#([0-9a-fA-F]{6})"/.exec(tag)?.[1];
  if (!fill) continue;
  rects.push({
    rgb: [0, 2, 4].map((i) => parseInt(fill.slice(i, i + 2), 16)),
    x: attr(tag, 'x'), y: attr(tag, 'y'), w: attr(tag, 'width'), h: attr(tag, 'height'),
  });
}

/**
 * A size×size RGBA image: optional background (square or circle) and the
 * 16x16 ball scaled by `scale`, centred.
 */
function icon(size, scale, background) {
  const rgba = Buffer.alloc(size * size * 4);
  const set = (x, y, [r, g, b]) => {
    const o = (y * size + x) * 4;
    rgba[o] = r;
    rgba[o + 1] = g;
    rgba[o + 2] = b;
    rgba[o + 3] = 255;
  };
  if (background) {
    const c = (size - 1) / 2;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (background === 'square' || Math.hypot(x - c, y - c) <= size / 2) set(x, y, BG);
      }
    }
  }
  const off = Math.floor((size - 16 * scale) / 2);
  for (const r of rects) {
    for (let y = r.y * scale; y < (r.y + r.h) * scale; y++) {
      for (let x = r.x * scale; x < (r.x + r.w) * scale; x++) set(off + x, off + y, r.rgb);
    }
  }
  return png(size, rgba);
}

// Minimal PNG encoder (8-bit RGBA, no filter)
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// Density → pixels per dp ×4 (mdpi = 4/4)
const DENSITIES = { mdpi: 4, hdpi: 6, xhdpi: 8, xxhdpi: 12, xxxhdpi: 16 };
for (const [name, q] of Object.entries(DENSITIES)) {
  const dir = `${RES}/mipmap-${name}`;
  mkdirSync(dir, { recursive: true });
  // Legacy icons (48 dp): the ball on the dark background
  const legacy = 12 * q;
  writeFileSync(`${dir}/ic_launcher.png`, icon(legacy, q / 2, 'square'));
  writeFileSync(`${dir}/ic_launcher_round.png`, icon(legacy, q / 2, 'circle'));
  // Adaptive icon foreground (108 dp, the ball inside the 66 dp safe circle);
  // the background is the colour @color/ic_launcher_background
  writeFileSync(`${dir}/ic_launcher_foreground.png`, icon(27 * q, q, null));
}
// Splash (before Android 12): the ball in the middle of the dark screen
mkdirSync(`${RES}/drawable-nodpi`, { recursive: true });
writeFileSync(`${RES}/drawable-nodpi/splash_ball.png`, icon(128, 8, null));
console.log('android icons generated');
