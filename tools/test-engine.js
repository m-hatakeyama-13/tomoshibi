// 生成器の確かめ：大きさと設定ごとに、作れる割合・難しさの分布・かかる時間を測る
const E = require('../engine.js');

function show(p) {
  const rows = [];
  for (let y = 0; y < p.h; y++) {
    let r = '';
    for (let x = 0; x < p.w; x++) {
      const k = p.kind[y * p.w + x];
      if (k === 2) r += ' #';
      else if (k === 1) r += ' ' + p.src.find(s => s.x === x && s.y === y).n;
      else r += ' .';
    }
    rows.push(r);
  }
  return rows.join('\n');
}

const sizes = [[4, 4], [5, 5], [6, 6], [6, 8], [7, 7], [7, 9], [8, 8], [8, 10], [9, 9], [10, 10]];
const modes = [
  { name: 'やさしい', p: 0.55, tierMin: 0, tierMax: 0, harden: 0, want: 'easy', keep: 3 },
  { name: 'ふつう', p: 0.62, tierMin: 0, tierMax: 0, harden: 4, want: 'hard', keep: 4 },
  { name: 'むずかしい', p: 0.72, tierMin: 0, tierMax: 0, harden: 99, want: 'hard', keep: 8, maxN: 12 },
  { name: 'たつじん', p: 0.7, tierMin: 1, tierMax: 1, harden: 99, want: 'hard', keep: 2, tries: 60000, ms: 3000, maxN: 12 },
];
for (const [w, h] of sizes) {
  for (const m of modes) {
    const t0 = Date.now();
    let ok = 0, tot = 0, nsrc = 0, score = 0, maxMs = 0, tierHit = 0, probes = 0, cand = 0, ones = 0;
    const runs = 12;
    for (let i = 0; i < runs; i++) {
      const t1 = Date.now();
      const puz = E.generate(Object.assign({ w, h, maxN: 9 }, m, m.maxN && Math.max(w, h) < 7 ? { maxN: 9 } : {}), 1000 + i * 7919 + w * 31 + h);
      maxMs = Math.max(maxMs, Date.now() - t1);
      tot++;
      if (!puz) continue;
      if (!E.verify(puz, puz.sol)) { console.log('答えが正しくない!'); process.exit(1); }
      if (E.solve(puz, 2).count !== 1) { console.log('一意でない!'); process.exit(1); }
      ok++;
      if (puz.meta.tier >= m.tierMin && puz.meta.tier <= m.tierMax) tierHit++;
      nsrc += puz.src.length; score += puz.meta.score; probes += puz.meta.probes; cand += puz.meta.avgCand; ones += puz.meta.ones;
    }
    const ms = (Date.now() - t0) / runs, o = Math.max(1, ok);
    console.log(`${w}x${h} ${m.name}: ok ${ok}/${tot} 目標tier ${tierHit} 平均${ms.toFixed(0)}ms 最大${maxMs}ms 灯${(nsrc / o).toFixed(1)} 1の数${(ones / o).toFixed(1)} 候補${(cand / o).toFixed(2)} score${(score / o).toFixed(0)} probes${(probes / o).toFixed(1)}`);
  }
}
for (const m of modes) {
  const ex = E.generate(Object.assign({ w: 6, h: 6, maxN: 9 }, m), 42);
  console.log(m.name + '\n' + show(ex), JSON.stringify(ex.meta));
}
