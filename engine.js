// トモシビ — 盤面の自動生成・解答・難しさの判定
// ブラウザ本体・Web Worker・Node のどこからでも読めるようにしてある。
(function (root) {
  'use strict';

  const DX = [0, 1, 0, -1];
  const DY = [-1, 0, 1, 0]; // 0:上 1:右 2:下 3:左
  const EMPTY = 0, SRC = 1, WALL = 2;

  // ---- 乱数（種から同じ列を作る。日替わり問題で使う） ----
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hashSeed(str) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }
  function shuffle(arr, rand) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = (rand() * (i + 1)) | 0;
      const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }

  // ---- 解答器の下ごしらえ ----
  // p: { w, h, kind:[...], src:[{x,y,n}] }
  function prepare(p) {
    const w = p.w, h = p.h, S = p.src.length, N = w * h;
    const n = new Int16Array(S);
    const reach = new Int8Array(S * 4);
    const candArm = new Array(N), candK = new Array(N);
    const cells = [];
    for (let c = 0; c < N; c++) {
      if (p.kind[c] === EMPTY) { cells.push(c); candArm[c] = []; candK[c] = []; }
    }
    for (let i = 0; i < S; i++) {
      const s = p.src[i];
      n[i] = s.n;
      for (let d = 0; d < 4; d++) {
        // ax: 1=横だけ 2=縦だけ（矢じるしの灯）
        if ((s.ax === 1 && (d & 1) === 0) || (s.ax === 2 && (d & 1) === 1)) { reach[i * 4 + d] = 0; continue; }
        let x = s.x + DX[d], y = s.y + DY[d], k = 0;
        while (x >= 0 && y >= 0 && x < w && y < h && p.kind[y * w + x] === EMPTY && k < s.n) {
          k++;
          candArm[y * w + x].push(i * 4 + d);
          candK[y * w + x].push(k);
          x += DX[d]; y += DY[d];
        }
        reach[i * 4 + d] = k;
      }
    }
    return { w, h, S, N, n, reach, cells, candArm, candK };
  }

  // ---- 決まるところを決めていく（人が使う理屈と同じ） ----
  // lo/hi: それぞれの腕の長さの下限・上限。trace を渡すと「ここまで必ずのびる」を順に記録する。
  // 戻り値: 矛盾したら -1、そうでなければ回った周数。
  function propagate(P, lo, hi, trace) {
    const S = P.S, n = P.n, cells = P.cells, candArm = P.candArm, candK = P.candK;
    let changed = true, rounds = 0;
    while (changed) {
      changed = false;
      rounds++;
      for (let i = 0; i < S; i++) {
        const b = i * 4;
        let sLo = lo[b] + lo[b + 1] + lo[b + 2] + lo[b + 3];
        let sHi = hi[b] + hi[b + 1] + hi[b + 2] + hi[b + 3];
        if (sLo > n[i] || sHi < n[i]) return -1;
        for (let d = 0; d < 4; d++) {
          const a = b + d;
          const nl = n[i] - (sHi - hi[a]);
          if (nl > lo[a]) {
            sLo += nl - lo[a]; lo[a] = nl; changed = true;
            if (trace) trace.push(a, nl);
          }
          const nh = n[i] - (sLo - lo[a]);
          if (nh < hi[a]) { sHi -= hi[a] - nh; hi[a] = nh; changed = true; }
          if (lo[a] > hi[a]) return -1;
        }
      }
      for (let ci = 0; ci < cells.length; ci++) {
        const c = cells[ci];
        const ca = candArm[c], ck = candK[c];
        let valid = 0, def = 0, lastV = -1, defJ = -1;
        for (let j = 0; j < ca.length; j++) {
          if (hi[ca[j]] >= ck[j]) {
            valid++; lastV = j;
            if (lo[ca[j]] >= ck[j]) { def++; defJ = j; }
          }
        }
        if (valid === 0 || def > 1) return -1;
        if (def === 1) {
          if (valid > 1) {
            for (let j = 0; j < ca.length; j++) {
              if (j !== defJ && hi[ca[j]] >= ck[j]) { hi[ca[j]] = ck[j] - 1; changed = true; }
            }
          }
        } else if (valid === 1) {
          lo[ca[lastV]] = ck[lastV]; changed = true;
          if (trace) trace.push(ca[lastV], ck[lastV]);
        }
      }
    }
    return rounds;
  }

  function isSolved(P, lo, hi) {
    for (let a = 0; a < P.S * 4; a++) if (lo[a] !== hi[a]) return false;
    return true;
  }

  // ---- 解の数を数える（limit 個で打ち切り） ----
  function search(P, lo, hi, limit, sols, budget) {
    if (budget.n-- <= 0) return limit; // 打ち切り＝「一意でない」あつかい
    if (propagate(P, lo, hi, null) < 0) return 0;
    let best = -1, bestN = 99;
    const cells = P.cells;
    for (let ci = 0; ci < cells.length; ci++) {
      const c = cells[ci];
      const ca = P.candArm[c], ck = P.candK[c];
      let valid = 0, def = 0;
      for (let j = 0; j < ca.length; j++) {
        if (hi[ca[j]] >= ck[j]) { valid++; if (lo[ca[j]] >= ck[j]) def++; }
      }
      if (def === 0 && valid >= 2 && valid < bestN) { bestN = valid; best = c; }
    }
    if (best < 0) { sols.push(Int8Array.from(lo)); return 1; }
    let count = 0;
    const ca = P.candArm[best], ck = P.candK[best];
    for (let j = 0; j < ca.length; j++) {
      if (hi[ca[j]] < ck[j]) continue;
      const lo2 = lo.slice(), hi2 = hi.slice();
      if (lo2[ca[j]] < ck[j]) lo2[ca[j]] = ck[j];
      count += search(P, lo2, hi2, limit - count, sols, budget);
      if (count >= limit) break;
    }
    return count;
  }

  function solve(p, limit) {
    const P = prepare(p);
    const lo = new Int8Array(P.S * 4), hi = Int8Array.from(P.reach);
    const sols = [];
    const count = search(P, lo, hi, limit || 2, sols, { n: 4000 });
    return { count, sols };
  }

  // ---- 難しさの判定 ----
  // tier 0: 決まるところを順に決めるだけで解ける
  // tier 1: 「もしここまでのばしたら／のばさなかったら行きづまる」を1段だけ読む必要がある
  // tier 2: それでも解けない（出題しない）
  function analyze(p) {
    const P = prepare(p);
    const lo = new Int8Array(P.S * 4), hi = Int8Array.from(P.reach);
    const trace = [];
    let avgCand = 0;
    for (const c of P.cells) avgCand += P.candArm[c].length;
    avgCand /= Math.max(1, P.cells.length);
    let rounds = propagate(P, lo, hi, trace);
    if (rounds < 0) return null;
    const entry = trace.length / 2; // 先読みなしで進める最初の手の数
    let probes = 0;
    while (!isSolved(P, lo, hi)) {
      let found = false;
      outer:
      for (let ci = 0; ci < P.cells.length; ci++) {
        const c = P.cells[ci];
        const ca = P.candArm[c], ck = P.candK[c];
        for (let j = 0; j < ca.length; j++) {
          const a = ca[j], k = ck[j];
          if (hi[a] < k || lo[a] >= k) continue;
          // 仮に「ここまでのびる」とすると矛盾するか
          let lo2 = lo.slice(), hi2 = hi.slice();
          lo2[a] = k;
          if (propagate(P, lo2, hi2, null) < 0) { hi[a] = k - 1; found = true; break outer; }
          // 仮に「ここまではのびない」とすると矛盾するか
          lo2 = lo.slice(); hi2 = hi.slice();
          hi2[a] = k - 1;
          if (propagate(P, lo2, hi2, null) < 0) {
            lo[a] = k; trace.push(a, k); found = true; break outer;
          }
        }
      }
      if (!found) return { tier: 2, probes, rounds, avgCand, trace, entry };
      probes++;
      const r = propagate(P, lo, hi, trace);
      if (r < 0) return null;
      rounds += r;
    }
    return { tier: probes === 0 ? 0 : 1, probes, rounds, avgCand, trace, entry };
  }

  // ---- 盤面を組み立てる（答えから先に作る） ----
  function construct(w, h, rand, o) {
    const N = w * h;
    const owner = new Int16Array(N).fill(-1); // -1:未定 -2:岩 0以上:ともしびの番号
    const srcs = [];
    if (o.mask) for (const c of o.mask) owner[c] = -2;
    const nWalls = o.walls | 0;
    for (let i = 0; i < nWalls; i++) {
      const c = (rand() * N) | 0;
      owner[c] = -2;
    }
    const order = shuffle(Array.from({ length: N }, (_, i) => i), rand);
    const maxN = o.maxN || 9;
    for (const c of order) {
      if (owner[c] !== -1) continue;
      const id = srcs.length;
      const arm = [0, 0, 0, 0];
      owner[c] = id;
      const x = c % w, y = (c / w) | 0;
      const dirs = shuffle([0, 1, 2, 3], rand);
      let budget = maxN;
      for (const d of dirs) {
        let run = 0, xx = x + DX[d], yy = y + DY[d];
        while (xx >= 0 && yy >= 0 && xx < w && yy < h && owner[yy * w + xx] === -1) {
          run++; xx += DX[d]; yy += DY[d];
        }
        let len = 0;
        while (len < run && len < budget && rand() < o.p) len++;
        for (let k = 1; k <= len; k++) owner[(y + DY[d] * k) * w + (x + DX[d] * k)] = id;
        arm[d] = len;
        budget -= len;
      }
      srcs.push({ c, arm, dead: false });
    }
    // 1マスも照らせないともしびは、となりに吸収してもらう。だめなら岩にする。
    for (let id = 0; id < srcs.length; id++) {
      const s = srcs[id];
      if (s.arm[0] + s.arm[1] + s.arm[2] + s.arm[3] > 0) continue;
      const x = s.c % w, y = (s.c / w) | 0;
      let done = false;
      for (const d of shuffle([0, 1, 2, 3], rand)) {
        const xx = x + DX[d], yy = y + DY[d];
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const nb = yy * w + xx, o2 = owner[nb];
        if (o2 < 0 || o2 === id) continue;
        const s2 = srcs[o2];
        const dd = (d + 2) % 4; // nb から見て自分の方向
        const sx = s2.c % w, sy = (s2.c / w) | 0;
        const n2 = s2.arm[0] + s2.arm[1] + s2.arm[2] + s2.arm[3];
        if (n2 >= maxN) continue;
        // nb は s2 の腕 dd の先端（または s2 そのもの）か
        const k = (xx - sx) * DX[dd] + (yy - sy) * DY[dd];
        const onLine = (sx + DX[dd] * k === xx) && (sy + DY[dd] * k === yy) && k >= 0;
        if (onLine && s2.arm[dd] === k) {
          s2.arm[dd] = k + 1; owner[s.c] = o2; s.dead = true; done = true; break;
        }
      }
      if (!done) {
        if (o.allowWall) { owner[s.c] = -2; s.dead = true; }
        else return null;
      }
    }
    return finish(w, h, owner, srcs);
  }

  function finish(w, h, owner, srcs) {
    const N = w * h;
    const kind = new Array(N).fill(EMPTY);
    for (let c = 0; c < N; c++) if (owner[c] === -2) kind[c] = WALL;
    const src = [], sol = [];
    for (const s of srcs) {
      if (s.dead) continue;
      kind[s.c] = SRC;
      src.push({ x: s.c % w, y: (s.c / w) | 0, n: s.arm[0] + s.arm[1] + s.arm[2] + s.arm[3], ax: 0 });
      sol.push(s.arm.slice());
    }
    return { w, h, kind, src, sol };
  }

  // 答えが2つあるとき、ちがいの出る場所に新しいともしびを置いて1つにしぼる
  function repair(p, other, rand) {
    const w = p.w;
    const options = [];
    for (let i = 0; i < p.src.length; i++) {
      for (let d = 0; d < 4; d++) {
        const A = p.sol[i][d], B = other[i * 4 + d];
        if (A > B) {
          for (let k = B + 1; k <= A - 1; k++) options.push([i, d, k]);
        }
      }
    }
    if (!options.length) return null;
    const [i, d, k] = options[(rand() * options.length) | 0];
    const s = p.src[i];
    const A = p.sol[i][d];
    const nx = s.x + DX[d] * k, ny = s.y + DY[d] * k;
    const kind = p.kind.slice();
    kind[ny * w + nx] = SRC;
    const src = p.src.map(q => ({ x: q.x, y: q.y, n: q.n, ax: q.ax | 0 }));
    const sol = p.sol.map(a => a.slice());
    sol[i][d] = k - 1;
    src[i].n -= (A - k + 1);
    if (src[i].n <= 0) return null;
    const arm = [0, 0, 0, 0];
    arm[d] = A - k;
    src.push({ x: nx, y: ny, n: A - k, ax: 0 });
    sol.push(arm);
    return { w: p.w, h: p.h, kind, src, sol };
  }

  // 答えが1つのまま、ともしびを「くっつけて」数を減らし、手ごたえを上げる
  // （まっすぐ並んだ2つを1つにまとめる。まとめても答えが1つで、難しさが上限以内なら採用）
  function harden(p, rand, tierMax, maxSteps, maxN) {
    const w = p.w;
    let steps = 0;
    let guard = 0;
    while (steps < maxSteps && guard++ < 60) {
      // どのマスがどの腕のものか
      const ownS = new Int16Array(w * p.h).fill(-1), ownD = new Int8Array(w * p.h);
      for (let i = 0; i < p.src.length; i++) {
        const s = p.src[i];
        ownS[s.y * w + s.x] = i; ownD[s.y * w + s.x] = -1;
        for (let d = 0; d < 4; d++) for (let k = 1; k <= p.sol[i][d]; k++) {
          const c = (s.y + DY[d] * k) * w + (s.x + DX[d] * k);
          ownS[c] = i; ownD[c] = d;
        }
      }
      const opts = [];
      for (let j = 0; j < p.src.length; j++) {
        const B = p.src[j], bs = p.sol[j];
        for (let d = 0; d < 4; d++) {
          if (bs[(d + 1) % 4] || bs[(d + 2) % 4] || bs[(d + 3) % 4]) continue;
          const px = B.x - DX[d], py = B.y - DY[d];
          if (px < 0 || py < 0 || px >= w || py >= p.h) continue;
          const pc = py * w + px, i = ownS[pc];
          if (i < 0 || i === j) continue;
          if (ownD[pc] !== -1 && ownD[pc] !== d) continue;
          if (p.src[i].n + 1 + bs[d] > maxN) continue;
          const ax = p.src[i].ax | 0;
          if ((ax === 1 && (d & 1) === 0) || (ax === 2 && (d & 1) === 1)) continue;
          opts.push([i, j, d]);
        }
      }
      if (!opts.length) break;
      shuffle(opts, rand);
      let applied = false;
      for (let t = 0; t < opts.length && t < 6; t++) {
        const [i, j, d] = opts[t];
        const kind = p.kind.slice();
        kind[p.src[j].y * w + p.src[j].x] = EMPTY;
        const src = [], sol = [];
        for (let q = 0; q < p.src.length; q++) {
          if (q === j) continue;
          const s = p.src[q];
          const a = p.sol[q].slice();
          let n = s.n;
          if (q === i) { const add = 1 + p.sol[j][d]; a[d] += add; n += add; }
          src.push({ x: s.x, y: s.y, n, ax: s.ax | 0 }); sol.push(a);
        }
        const q2 = { w: p.w, h: p.h, kind, src, sol };
        if (src.length < 2) continue;
        if (solve(q2, 2).count !== 1) continue;
        const a = analyze(q2);
        if (!a || a.tier > tierMax) continue;
        p = q2; applied = true; steps++;
        break;
      }
      if (!applied) break;
    }
    return p;
  }

  // ---- 出題する盤面を1つ作る ----
  // spec: { w, h, p, walls, maxN, tierMin, tierMax, want:'easy'|'hard', tries, harden, ms }
  function generate(spec, seed) {
    const rand = mulberry32(seed >>> 0);
    const w = spec.w, h = spec.h;
    const tierMin = spec.tierMin || 0, tierMax = spec.tierMax == null ? 1 : spec.tierMax;
    const keep = spec.keep || 3;
    const maxTries = spec.tries || 3000;
    const deadline = Date.now() + (spec.ms || 1200);
    const found = [];
    let fallback = null;
    for (let t = 0; t < maxTries && found.length < keep; t++) {
      if ((t & 15) === 15 && Date.now() > deadline && (fallback || t > 20000)) break;
      const pJit = Math.min(0.9, Math.max(0.3, spec.p + (rand() - 0.5) * 0.12));
      let p = construct(w, h, rand, {
        p: pJit, walls: spec.walls | 0, maxN: spec.maxN || 9, allowWall: !!spec.allowWall, mask: spec.mask
      });
      if (!p || p.src.length < 2) continue;
      if (spec.axis) {
        for (let i = 0; i < p.src.length; i++) {
          const a = p.sol[i], hz = a[1] + a[3], vt = a[0] + a[2];
          if (p.src[i].n < 2 || rand() >= spec.axis) continue;
          if (vt === 0) p.src[i].ax = 1; else if (hz === 0) p.src[i].ax = 2;
        }
      }
      let ok = false;
      for (let r = 0; r < 8; r++) {
        const res = solve(p, 2);
        if (res.count === 1) { ok = true; break; }
        if (res.count === 0) break;
        // 作った答えとちがうほうを探す
        let other = null;
        for (const s of res.sols) {
          let same = true;
          for (let i = 0; i < p.src.length && same; i++)
            for (let d = 0; d < 4; d++) if (s[i * 4 + d] !== p.sol[i][d]) { same = false; break; }
          if (!same) { other = s; break; }
        }
        if (!other) break;
        p = repair(p, other, rand);
        if (!p) break;
      }
      if (!ok) continue;
      if (spec.harden) p = harden(p, rand, tierMax, spec.harden, spec.maxN || 9);
      const a = analyze(p);
      if (!a || a.tier === 2) continue;
      if (a.tier === 1 && a.entry < 2) continue; // 入口のない問題は出さない
      let ones = 0;
      for (const s of p.src) if (s.n === 1) ones++;
      p.meta = { tier: a.tier, probes: a.probes, rounds: a.rounds, avgCand: +a.avgCand.toFixed(2), nsrc: p.src.length, ones };
      p.hints = a.trace;
      const score = a.tier * 100 + a.probes * 12 + a.rounds * 2 + a.avgCand * 10 - ones * 2;
      p.meta.score = Math.round(score);
      if (!fallback || Math.abs(a.tier - tierMax) < Math.abs(fallback.meta.tier - tierMax)) fallback = p;
      if (a.tier < tierMin || a.tier > tierMax) continue;
      found.push(p);
    }
    let best = null;
    for (const p of found) {
      if (!best) best = p;
      else if (spec.want === 'easy' ? p.meta.score < best.meta.score : p.meta.score > best.meta.score) best = p;
    }
    const out = best || fallback;
    if (out) { out.seed = seed >>> 0; out.voids = spec.mask || []; }
    return out;
  }

  // 答え合わせ（テスト用）
  function verify(p, arms) {
    const w = p.w, h = p.h, cover = new Int8Array(w * h);
    for (let i = 0; i < p.src.length; i++) {
      const s = p.src[i];
      let sum = 0;
      for (let d = 0; d < 4; d++) {
        const len = arms[i][d]; sum += len;
        if (len && ((s.ax === 1 && (d & 1) === 0) || (s.ax === 2 && (d & 1) === 1))) return false;
        for (let k = 1; k <= len; k++) {
          const x = s.x + DX[d] * k, y = s.y + DY[d] * k;
          if (x < 0 || y < 0 || x >= w || y >= h) return false;
          if (p.kind[y * w + x] !== EMPTY) return false;
          if (cover[y * w + x]++) return false;
        }
      }
      if (sum !== s.n) return false;
    }
    for (let c = 0; c < w * h; c++) if (p.kind[c] === EMPTY && !cover[c]) return false;
    return true;
  }

  const api = { DX, DY, EMPTY, SRC, WALL, mulberry32, hashSeed, prepare, propagate, solve, analyze, construct, generate, verify };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.TomoEngine = api;
})(typeof self !== 'undefined' ? self : (typeof globalThis !== 'undefined' ? globalThis : this));
