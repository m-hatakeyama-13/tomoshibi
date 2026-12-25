// 大量テスト：旅の最初の120レベル×3ペース＋自由モードの全組み合わせで、
// 「答えが正しい・答えが1つ・ヒントの順にたどると必ず解ける・岩やかたちが守られる」を確かめる。
const fs = require('fs');
const path = require('path');
const E = require('../engine.js');
// app.js から、盤面の決め方（journeySpec / fullSpec / shapeMask）だけを取り出して使う
const src = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
const cut = (from, to) => src.slice(src.indexOf(from), src.indexOf(to));
const code = 'const clamp = (v, a, b) => Math.max(a, Math.min(b, v));\n' +
  cut('  const MODES = {', '  // ================= 盤面づくり') +
  '\nreturn { journeySpec, fullSpec, shapeMask, MODES, MODE_ORDER, SHAPES, FREE_SIZES };';
const A = new Function('window', 'E', code)({ innerWidth: 440, innerHeight: 956 }, E);

let n = 0, bad = 0, slow = 0, worst = 0, tierMiss = 0, arrows = 0, lamps = 0;
const tiers = {};
function check(spec, seed, label, wantTier) {
  const t0 = Date.now();
  const p = E.generate(spec, seed);
  const ms = Date.now() - t0; worst = Math.max(worst, ms); if (ms > 1000) slow++;
  n++;
  const fail = m => { bad++; console.log('NG', label, m); };
  if (!p) return fail('作れなかった');
  if (!E.verify(p, p.sol)) return fail('答えが正しくない');
  if (E.solve(p, 2).count !== 1) return fail('答えが1つでない');
  if (p.meta.tier > 1) return fail('当て推量が要る');
  // ヒントの順にたどる
  const arms = p.src.map(() => [0, 0, 0, 0]);
  for (let j = 0; j < p.hints.length; j += 2) { const i = p.hints[j] >> 2, d = p.hints[j] & 3; arms[i][d] = Math.max(arms[i][d], p.hints[j + 1]); if (arms[i][d] > p.sol[i][d]) return fail('ヒントが答えをこえた'); }
  if (!E.verify(p, arms)) return fail('ヒントだけでは解けない');
  for (const c of (spec.mask || [])) if (p.kind[c] !== 2) return fail('かたちが守られていない');
  for (const s of p.src) if (s.n < 1 || s.n > spec.maxN) return fail('数字が範囲外 ' + s.n);
  if (spec.axis) arrows += p.src.filter(s => s.ax).length; lamps += p.src.length;
  if (wantTier != null && p.meta.tier !== wantTier) tierMiss++;
  tiers[p.meta.tier] = (tiers[p.meta.tier] || 0) + 1;
}
for (let pace = 0; pace < 3; pace++) for (let L = 1; L <= 120; L++) {
  const s = A.journeySpec(L, pace);
  check(A.fullSpec(s), E.hashSeed('journey:1:' + L + ':' + pace), `旅 L${L} pace${pace} ${s.w}x${s.h} ${s.mode} ${s.shape || ''}`, s.mode === 'expert' ? 1 : 0);
}
for (const size of A.FREE_SIZES) for (const mode of A.MODE_ORDER) for (const shape of ['none'].concat(A.SHAPES)) {
  const [w, h] = size.split('x').map(Number);
  if (shape !== 'none' && (w < 5 || h < 5)) continue;
  for (let k = 0; k < 2; k++) check(A.fullSpec({ w, h, mode, walls: 0, shape }), 9000 + n * 31 + k, `自由 ${size} ${mode} ${shape}`, mode === 'expert' ? 1 : 0);
  // しかけ（岩・矢じるし）つき
  check(A.fullSpec({ w, h, mode, walls: Math.max(1, Math.round(w * h * 0.07)), shape, axis: 0.7 }), 5000 + n * 17, `自由 ${size} ${mode} ${shape} 岩＋矢じるし`, mode === 'expert' ? 1 : 0);
  check(A.fullSpec({ w, h, mode, walls: 0, shape, axis: 0.7 }), 7000 + n * 13, `自由 ${size} ${mode} ${shape} 矢じるし`, mode === 'expert' ? 1 : 0);
}
for (let d = 1; d <= 60; d++) {
  const t = '2027-' + String(1 + (d % 12)).padStart(2, '0') + '-' + String(1 + (d % 28)).padStart(2, '0');
  const spec = A.fullSpec({ w: 7, h: 7, mode: 'hard', walls: 0 }, true);
  const a = E.generate(spec, E.hashSeed('tomoshibi-daily:' + t)), b = E.generate(spec, E.hashSeed('tomoshibi-daily:' + t));
  n++;
  if (JSON.stringify(a.src) !== JSON.stringify(b.src)) { bad++; console.log('NG 日替わりが毎回同じにならない', t); }
}
console.log(`矢じるしの灯 ${arrows} 個`);
console.log(`確かめた盤面 ${n} ／ 不合格 ${bad} ／ 1秒超 ${slow} ／ 最長 ${worst}ms ／ 狙った段階と違う ${tierMiss} ／ 段階の内訳 ${JSON.stringify(tiers)}`);
process.exit(bad ? 1 : 0);
