// アイコンの PNG を作る（外部の道具なし。Node の zlib だけで書き出す）
const zlib = require('zlib');
const fs = require('fs');
const path = require('path');

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(w, h, px) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    px.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

// 角の丸い四角までの距離（内側が負）
function sdRound(x, y, cx, cy, hw, hh, r) {
  const qx = Math.abs(x - cx) - hw + r, qy = Math.abs(y - cy) - hh + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}
const mix = (a, b, t) => a + (b - a) * t;

function render(size, opts) {
  const S = 3; // なめらかにするため 3x3 で平均
  const px = Buffer.alloc(size * size * 4);
  const scale = opts.scale;      // 絵の大きさ（マスカブル用は小さめ）
  const beams = [
    { dx: 1, dy: 0, len: 0.33, col: [124, 212, 255] },
    { dx: 0, dy: 1, len: 0.25, col: [255, 143, 171] },
    { dx: -1, dy: 0, len: 0.29, col: [157, 255, 176] },
    { dx: 0, dy: -1, len: 0.35, col: [200, 166, 255] }
  ];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let R = 0, Gc = 0, B = 0, A = 0;
    for (let sy = 0; sy < S; sy++) for (let sx = 0; sx < S; sx++) {
      const u = (x + (sx + 0.5) / S) / size, v = (y + (sy + 0.5) / S) / size;
      // 背景
      const inBg = opts.round ? sdRound(u, v, 0.5, 0.5, 0.5, 0.5, 0.225) <= 0 : true;
      if (!inBg) continue;
      const g = Math.hypot(u - 0.5, v - 0.3);
      let r = mix(30, 7, Math.min(1, g * 1.3)), gg = mix(36, 10, Math.min(1, g * 1.3)), b = mix(104, 31, Math.min(1, g * 1.3));
      if (opts.flat) { r = 7; gg = 10; b = 31; } // 起動画面用：背景はアプリと同じ一色
      const U = (u - 0.5) / scale + 0.5, V = (v - 0.5) / scale + 0.5;
      // 光のすじ
      for (const bm of beams) {
        const ex = 0.5 + bm.dx * bm.len, ey = 0.5 + bm.dy * bm.len;
        const cx = (0.5 + ex) / 2, cy = (0.5 + ey) / 2;
        const hw = Math.abs(ex - 0.5) / 2 + 0.055, hh = Math.abs(ey - 0.5) / 2 + 0.055;
        const d = sdRound(U, V, cx, cy, hw, hh, 0.055);
        const glow = Math.max(0, 1 - Math.max(0, d) / 0.07) * 0.28;
        r = mix(r, bm.col[0], glow); gg = mix(gg, bm.col[1], glow); b = mix(b, bm.col[2], glow);
        if (d <= 0) { r = bm.col[0]; gg = bm.col[1]; b = bm.col[2]; }
      }
      // 中央の灯
      const dl = sdRound(U, V, 0.5, 0.5, 0.135, 0.135, 0.045);
      const gl = Math.max(0, 1 - Math.max(0, dl) / 0.1) * 0.5;
      r = mix(r, 255, gl); gg = mix(gg, 190, gl); b = mix(b, 90, gl);
      if (dl <= 0) {
        const t = clamp01((U - 0.365 + V - 0.365) / 0.54);
        r = 255; gg = mix(200, 159, t); b = mix(87, 90, t);
        if (Math.hypot(U - 0.5, V - 0.5) < 0.045) { r = 255; gg = 255; b = 255; }
      }
      R += r; Gc += gg; B += b; A += 255;
    }
    const n = S * S, i = (y * size + x) * 4;
    const a = A / n;
    px[i] = a ? Math.round(R / (A / 255)) : 0;
    px[i + 1] = a ? Math.round(Gc / (A / 255)) : 0;
    px[i + 2] = a ? Math.round(B / (A / 255)) : 0;
    px[i + 3] = Math.round(a);
  }
  return opts.raw ? px : png(size, size, px);
}

// 起動画面：一色の背景のまん中に絵を置く
function splash(w, h) {
  const px = Buffer.alloc(w * h * 4);
  for (let i = 0; i < w * h; i++) { px[i * 4] = 7; px[i * 4 + 1] = 10; px[i * 4 + 2] = 31; px[i * 4 + 3] = 255; }
  const s = Math.round(Math.min(w, h) * 0.42);
  const art = render(s, { round: false, scale: 0.8, flat: true, raw: true });
  const x0 = Math.round((w - s) / 2), y0 = Math.round((h - s) / 2 - h * 0.04);
  for (let y = 0; y < s; y++) art.copy(px, ((y0 + y) * w + x0) * 4, y * s * 4, (y + 1) * s * 4);
  return png(w, h, px);
}
function clamp01(v) { return Math.max(0, Math.min(1, v)); }

const out = path.join(__dirname, '..', 'icons');
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'icon-192.png'), render(192, { round: true, scale: 1 }));
fs.writeFileSync(path.join(out, 'icon-512.png'), render(512, { round: true, scale: 1 }));
fs.writeFileSync(path.join(out, 'maskable-512.png'), render(512, { round: false, scale: 0.72 }));
fs.writeFileSync(path.join(out, 'apple-touch-icon.png'), render(180, { round: false, scale: 0.9 }));
console.log('アイコンを書き出しました');

// iPhone 17 Pro Max と iPad Pro（M5・11インチ／13インチ）の起動画面
const sp = path.join(__dirname, '..', 'splash');
fs.mkdirSync(sp, { recursive: true });
const DEVICES = [['iphone-440x956', 440, 956, 3], ['ipad-834x1210', 834, 1210, 2], ['ipad-1032x1376', 1032, 1376, 2]];
const tags = [];
for (const [name, dw, dh, dpr] of DEVICES) {
  for (const o of ['portrait', 'landscape']) {
    const w = (o === 'portrait' ? dw : dh) * dpr, h = (o === 'portrait' ? dh : dw) * dpr;
    const file = `${name}-${o}.png`;
    fs.writeFileSync(path.join(sp, file), splash(w, h));
    tags.push(`<link rel="apple-touch-startup-image" media="screen and (device-width: ${dw}px) and (device-height: ${dh}px) and (-webkit-device-pixel-ratio: ${dpr}) and (orientation: ${o})" href="splash/${file}">`);
  }
}
console.log('起動画面を書き出しました。index.html に入れるタグ：\n' + tags.join('\n'));
