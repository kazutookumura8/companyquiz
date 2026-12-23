// アプリのアイコン（窓に灯りがともるビル）を作る。色や形を変えたいときだけ実行する:  node tools/icons.mjs
import fs from 'node:fs';
import zlib from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../icons');
const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = b => { let c = ~0; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
const chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]), o = Buffer.alloc(b.length + 8); o.writeUInt32BE(d.length); b.copy(o, 4); o.writeUInt32BE(crc(b), b.length + 4); return o; };
function png(n, px) {
  const raw = Buffer.alloc(n * (n * 3 + 1));
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const [r, g, b] = px((x + .5) / n * 100, (y + .5) / n * 100), i = y * (n * 3 + 1) + 1 + x * 3; raw[i] = r; raw[i + 1] = g; raw[i + 2] = b; }
  const h = Buffer.alloc(13); h.writeUInt32BE(n); h.writeUInt32BE(n, 4); h[8] = 8; h[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', h), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
// 100×100 の座標で描く。B=[左, 上, 幅, 列, 段], ON=灯っている窓
const B = [[14, 44, 22, 2, 5], [39, 18, 24, 2, 8], [66, 34, 20, 2, 6]];
const ON = ['0,0,1', '0,1,3', '0,1,0', '1,0,0', '1,1,1', '1,0,3', '1,1,4', '1,0,6', '1,1,6', '2,0,2', '2,1,0', '2,0,4', '2,1,3'];
const ground = 86;
function draw(scale) {
  return (x, y) => {
    x = 50 + (x - 50) / scale; y = 50 + (y - 50) / scale;
    const s = Math.max(0, Math.min(1, y / 100)), sky = [11 + 6 * s, 24 + 60 * s, 35 + 85 * s];
    if (y > ground) return [9, 20, 30];
    for (let i = 0; i < B.length; i++) {
      const [l, t, w, c, r] = B[i]; if (x < l || x > l + w || y < t) continue;
      const cw = w / c, rh = (ground - t) / r, ci = Math.min(c - 1, Math.floor((x - l) / cw)), ri = Math.min(r - 1, Math.floor((y - t) / rh));
      const u = (x - l) / cw - ci, v = (y - t) / rh - ri;
      if (u > .24 && u < .76 && v > .26 && v < .78) return ON.includes(`${i},${ci},${ri}`) ? [255, 200, 69] : [70, 98, 122];
      return i === 1 ? [38, 62, 84] : [30, 51, 70];
    }
    return sky;
  };
}
for (const [f, n, s] of [['icon-192.png', 192, 1], ['icon-512.png', 512, 1], ['icon-maskable.png', 512, .8], ['apple-touch-icon.png', 180, 1]]) fs.writeFileSync(path.join(OUT, f), png(n, draw(s)));
console.log('icons/ を作り直しました');
