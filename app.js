// トモシビ — 画面・操作・進行
(function () {
  'use strict';
  const E = window.TomoEngine;
  const DX = E.DX, DY = E.DY;
  const $ = s => document.querySelector(s);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // ================= 保存 =================
  const KEY = 'tomoshibi.v1';
  function defaults() {
    return {
      settings: { sound: true, pace: 1 },
      journey: { level: 1, salt: (Math.random() * 1e9) | 0 },
      stats: { clears: 0, noHint: 0, nh: 0 },
      daily: { streak: 0, last: '', done: {} },
      free: { size: '6x6', mode: 'normal', shape: 'none', gim: 'none', n: 0 },
      cur: {},
      best: {},
      seen: {}
    };
  }
  function load() {
    const d = defaults();
    try {
      const s = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (s) for (const k of Object.keys(d)) if (s[k] != null) d[k] = (typeof d[k] === 'object') ? Object.assign(d[k], s[k]) : s[k];
    } catch (e) { /* 保存が読めなければ初期状態から */ }
    return d;
  }
  let save = load();
  let persistTimer = 0;
  function persist() {
    try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) { /* 容量切れ等は無視 */ }
  }
  function persistSoon() { clearTimeout(persistTimer); persistTimer = setTimeout(persist, 250); }

  // ================= 難しさの段階 =================
  const MODES = {
    easy:   { p: 0.56, tierMin: 0, tierMax: 0, harden: 1,  want: 'easy', keep: 3 },
    normal: { p: 0.62, tierMin: 0, tierMax: 0, harden: 4,  want: 'hard', keep: 4 },
    hard:   { p: 0.72, tierMin: 0, tierMax: 0, harden: 99, want: 'hard', keep: 8 },
    expert: { p: 0.70, tierMin: 1, tierMax: 1, harden: 99, want: 'hard', keep: 2, tries: 60000, ms: 3000 }
  };
  const MODE_ORDER = ['easy', 'normal', 'hard', 'expert'];
  const MODE_NAME = { easy: 'やさしい', normal: 'ふつう', hard: 'むずかしい', expert: 'たつじん' };
  const SIZE_STEPS = [[4, 4], [4, 5], [5, 5], [5, 6], [6, 6], [6, 7], [6, 8], [7, 8], [7, 9], [8, 9], [8, 10]];
  const FREE_SIZES = ['4x4', '5x5', '6x6', '6x8', '7x7', '7x9', '8x8', '8x10', '9x9', '10x10'];
  const PACE_NAME = ['ゆったり', 'ふつう', 'てごわい'];
  const SHAPES = ['ring', 'plus', 'diamond', 'drum', 'stairs'];
  const SHAPE_NAME = { none: 'なし', ring: 'わっか', plus: '十字', diamond: 'ひし形', drum: 'つづみ', stairs: 'かいだん' };
  const GIM_NAME = { none: 'なし', rock: '岩', arrow: '矢じるし', both: '岩＋矢じるし' };
  const extras = s => (s.walls ? ' ・ 岩' : '') + (s.axis ? ' ・ 矢じるし' : '') + (s.shape && s.shape !== 'none' ? ' ・ ' + SHAPE_NAME[s.shape] : '');
  // マスのない所（光が通れない）を決める
  function shapeMask(w, h, type) {
    const v = [];
    const cut = (x, y) => {
      if (type === 'ring') {
        const hw = w % 2 ? (w >= 7 ? 3 : 1) : (w >= 10 ? 4 : 2), hh = h % 2 ? (h >= 7 ? 3 : 1) : (h >= 10 ? 4 : 2);
        const x0 = (w - hw) / 2, y0 = (h - hh) / 2;
        return x >= x0 && x < x0 + hw && y >= y0 && y < y0 + hh;
      }
      if (type === 'plus') {
        const cw = Math.max(1, Math.floor(w / 3.4)), ch = Math.max(1, Math.floor(h / 3.4));
        return (x < cw || x >= w - cw) && (y < ch || y >= h - ch);
      }
      if (type === 'diamond') {
        const dx = Math.abs(x - (w - 1) / 2) / (w / 2), dy = Math.abs(y - (h - 1) / 2) / (h / 2);
        return dx + dy > 1.18;
      }
      if (type === 'drum') {
        const d = w >= 7 ? 2 : 1, t = Math.floor(h / 3);
        return y >= t && y < h - t && (x < d || x >= w - d);
      }
      if (type === 'stairs') {
        const cw = Math.floor(w / 2), ch = Math.max(1, Math.floor(h / 3));
        return (x >= w - cw && y < ch) || (x < cw && y >= h - ch);
      }
      return false;
    };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (cut(x, y)) v.push(y * w + x);
    return v;
  }

  // 旅のレベルごとの盤面。8問で1章：やさしい入口 → ふつう → 息ぬき → 山場、の波にする。
  function journeySpec(L, pace) {
    if (L === 1) return { w: 3, h: 3, mode: 'easy', walls: 0 };
    if (L <= 3) return { w: 4, h: 4, mode: 'easy', walls: 0 };
    const k = L - 4, chap = Math.floor(k / 8), pos = k % 8;
    let si = Math.floor(chap * 1.5) + (pos >= 4 ? 1 : 0) + (pace - 1);
    const pattern = ['easy', 'normal', 'normal', 'easy', 'normal', 'hard', 'normal', 'hard'];
    let mi = MODE_ORDER.indexOf(pattern[pos]);
    if (chap < 1) mi = Math.min(mi, 1);
    if (chap >= 4 && pos === 7) mi = 3;
    if (chap >= 6 && pos === 5) mi = 3;
    mi += (pace - 1);
    if (pos === 3) si -= 1;
    if (pos === 7) si += 1;
    si = clamp(si, 0, SIZE_STEPS.length - 1); mi = clamp(mi, 0, 3);
    const [w, h] = SIZE_STEPS[si];
    let walls = 0, shape = null, axis = 0;
    if (chap >= 2 && pos === 2) walls = Math.max(1, Math.round(w * h * 0.07));
    if (chap >= 1 && pos === 6 && w >= 5) shape = SHAPES[(chap - 1) % SHAPES.length];
    if (chap >= 3 && (pos === 4 || pos === 1)) axis = 0.7;
    return { w, h, mode: MODE_ORDER[mi], walls, shape, axis };
  }
  function fullSpec(s, deterministic) {
    let w = s.w, h = s.h;
    // 横長の画面では盤面も横長にする（日替わりは全員同じにするため回さない）
    if (!deterministic && w !== h && window.innerWidth > window.innerHeight * 1.15) { const t = w; w = h; h = t; }
    const big = Math.max(w, h) >= 7 && (s.mode === 'hard' || s.mode === 'expert');
    const o = Object.assign({ w, h, walls: s.walls | 0, allowWall: (s.walls | 0) > 0, maxN: big ? 12 : 9 }, MODES[s.mode]);
    if (s.shape && s.shape !== 'none') { o.mask = shapeMask(w, h, s.shape); o.allowWall = true; }
    if (s.axis) o.axis = s.axis;
    if (deterministic) { o.ms = 600000; o.tries = 2500; }
    return o;
  }

  // ================= 盤面づくり（裏で先回り） =================
  let worker = null, reqId = 0;
  const pending = new Map();
  function initWorker() {
    try {
      worker = new Worker('worker.js');
      worker.onmessage = e => {
        const r = pending.get(e.data.id);
        if (r) { pending.delete(e.data.id); r.res(e.data.puz); }
      };
      worker.onerror = () => {
        worker = null;
        for (const [, r] of pending) r.res(E.generate(r.spec, r.seed));
        pending.clear();
      };
    } catch (e) { worker = null; }
  }
  function gen(spec, seed) {
    return new Promise(res => {
      if (worker) { const id = ++reqId; pending.set(id, { res, spec, seed }); worker.postMessage({ id, spec, seed }); }
      else setTimeout(() => res(E.generate(spec, seed)), 0);
    }).then(p => p || E.generate(Object.assign({}, spec, MODES.normal, { tierMin: 0, tierMax: 1 }), (seed ^ 0x5bd1e995) >>> 0))
      .then(p => p || E.generate(Object.assign({ w: 5, h: 5, maxN: 9 }, MODES.easy, { tries: 100000, ms: 5000 }), (seed + 12345) >>> 0));
  }
  const prefetch = {};
  function journeyKey(L) { return 'j' + L + 'p' + save.settings.pace + (window.innerWidth > window.innerHeight * 1.15 ? 'w' : 't'); }
  function getJourney(L) {
    const key = journeyKey(L);
    if (!prefetch[key]) {
      const s = journeySpec(L, save.settings.pace);
      prefetch[key] = gen(fullSpec(s), E.hashSeed('journey:' + save.journey.salt + ':' + L + ':' + save.settings.pace)).then(p => { p.label = s; return p; });
    }
    return prefetch[key];
  }

  // ================= 音 =================
  let actx = null, master = null;
  function audio() {
    if (!save.settings.sound) return null;
    try {
      if (!actx) {
        actx = new (window.AudioContext || window.webkitAudioContext)();
        master = actx.createGain(); master.gain.value = 0.55; master.connect(actx.destination);
      }
      if (actx.state !== 'running') actx.resume();
    } catch (e) { return null; }
    return actx;
  }
  function tone(freq, dur, type, vol, delay) {
    const a = audio(); if (!a) return;
    const t = a.currentTime + (delay || 0);
    const o = a.createOscillator(), g = a.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol || 0.2, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + dur + 0.03);
  }
  const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28];
  const note = i => 261.63 * Math.pow(2, SCALE[clamp(i, 0, SCALE.length - 1)] / 12);
  const sfx = {
    tick(step) { tone(note(step), 0.16, 'triangle', 0.16); },
    back() { tone(196, 0.09, 'sine', 0.1); },
    done(step) { tone(note(step), 0.4, 'sine', 0.16); tone(note(step) * 1.5, 0.5, 'sine', 0.12, 0.07); },
    block() { tone(110, 0.08, 'sine', 0.12); },
    hint() { tone(880, 0.25, 'sine', 0.1); tone(1320, 0.35, 'sine', 0.08, 0.09); },
    win() { [0, 2, 4, 5, 7].forEach((s, i) => tone(note(s) * 2, 0.5, 'triangle', 0.14, i * 0.085)); tone(note(0), 1.1, 'sine', 0.12, 0.42); tone(note(2) , 1.1, 'sine', 0.09, 0.42); tone(note(4) * 1, 1.1, 'sine', 0.09, 0.42); },
    ui() { tone(660, 0.07, 'sine', 0.07); }
  };
  const hapt = document.getElementById('haptL');
  function buzz(ms, strong) {
    try {
      if (navigator.vibrate) navigator.vibrate(ms);
      else if (strong && hapt) hapt.click(); // iPhone：スイッチの触感
    } catch (e) { /* 振動なしの機種 */ }
  }

  // ================= ゲームの状態 =================
  const cv = $('#board'), ctx = cv.getContext('2d');
  let G = null;           // いま遊んでいる盤面
  let Lay = { cell: 40, ox: 0, oy: 0, tCell: 40, tOx: 0, tOy: 0, lift: 0, side: 0, W: 0, H: 0, dpr: 1 };
  let raf = 0, lastTs = 0;

  function colorsFor(src, seed) {
    const n = src.length, base = (seed % 360 + 360) % 360, out = [], hs = [];
    const K = 18, hd = (a, b) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };
    for (let i = 0; i < n; i++) {
      let best = 0, bestCost = Infinity;
      for (let k = 0; k < K; k++) {
        const h = (base + ((k * 7 + i * 5) % K) * (360 / K)) % 360;
        let cost = 0;
        for (let j = 0; j < i; j++) {
          const dist = Math.abs(src[i].x - src[j].x) + Math.abs(src[i].y - src[j].y);
          cost += Math.max(0, 70 - hd(h, hs[j])) / (dist * dist);
        }
        if (cost < bestCost - 1e-9) { bestCost = cost; best = h; }
      }
      hs.push(best);
      const h = best, L = (h > 215 && h < 275) ? 72 : 66; // 青むらさきは背景に沈むので少し明るく
      out.push({ h, main: `hsl(${h}, 88%, ${L}%)`, soft: `hsla(${h}, 88%, ${L}%, .24)`, glow: `hsla(${h}, 90%, ${L}%, .3)`, text: `hsl(${h}, 95%, ${L + 12}%)` });
    }
    return out;
  }

  function startPuzzle(puz, info, resume) {
    const w = puz.w, h = puz.h;
    let empties = 0;
    for (let c = 0; c < w * h; c++) if (puz.kind[c] === 0) empties++;
    G = {
      puz, info, w, h, empties, voids: new Set(puz.voids || []),
      arms: puz.src.map(() => [0, 0, 0, 0]),
      vis: puz.src.map(() => [0, 0, 0, 0]),
      pulse: puz.src.map(() => 0),
      occS: new Int16Array(w * h).fill(-1), occD: new Int8Array(w * h), occK: new Int8Array(w * h),
      colors: colorsFor(puz.src, (puz.seed || 0) % 360),
      undo: [], hints: 0, hintStage: 0, hintFx: null, candFx: null, tut: null,
      elapsed: 0, tickFrom: performance.now(), won: false, winAt: 0, winFrom: 0,
      particles: [], drag: null, moved: false
    };
    if (resume && resume.arms && resume.arms.length === puz.src.length) {
      G.arms = resume.arms.map(a => a.slice());
      G.vis = resume.arms.map(a => a.slice());
      G.elapsed = resume.elapsed || 0; G.hints = resume.hints || 0;
    }
    rebuildOcc();
    $('#gTitle').textContent = info.title;
    $('#gSub').textContent = info.sub || '';
    $('#loading').classList.add('hidden');
    Lay.lift = 0; Lay.side = 0;
    layout();
    updateHud();
    setupTutorial();
    dirty();
  }

  const used = i => { const a = G.arms[i]; return a[0] + a[1] + a[2] + a[3]; };
  function lit() { let s = 0; for (let i = 0; i < G.arms.length; i++) s += used(i); return s; }
  function rebuildOcc() {
    const w = G.w; G.occS.fill(-1);
    for (let i = 0; i < G.puz.src.length; i++) {
      const s = G.puz.src[i];
      for (let d = 0; d < 4; d++) for (let k = 1; k <= G.arms[i][d]; k++) {
        const c = (s.y + DY[d] * k) * w + (s.x + DX[d] * k);
        G.occS[c] = i; G.occD[c] = d; G.occK[c] = k;
      }
    }
  }
  function maxLen(i, d) {
    const s = G.puz.src[i], w = G.w, h = G.h;
    if ((s.ax === 1 && (d & 1) === 0) || (s.ax === 2 && (d & 1) === 1)) return 0;
    const cap = s.n - (used(i) - G.arms[i][d]);
    let k = 0, x = s.x + DX[d], y = s.y + DY[d];
    while (k < cap && x >= 0 && y >= 0 && x < w && y < h) {
      const c = y * w + x;
      if (G.puz.kind[c] !== 0) break;
      if (G.occS[c] >= 0 && !(G.occS[c] === i && G.occD[c] === d)) break;
      k++; x += DX[d]; y += DY[d];
    }
    return k;
  }
  function setArm(i, d, len, quiet) {
    const old = G.arms[i][d];
    if (len === old) return false;
    const wasDone = used(i) === G.puz.src[i].n;
    G.arms[i][d] = len; rebuildOcc();
    const u = used(i), nowDone = u === G.puz.src[i].n;
    if (!quiet) {
      if (nowDone && !wasDone) { sfx.done(Math.min(u, 9)); buzz(14, true); }
      else if (len > old) { sfx.tick(Math.min(u, 12)); buzz(5); }
      else sfx.back();
    }
    if (nowDone && !wasDone) { G.pulse[i] = 1; burst(i, 9); }
    G.hintStage = 0; G.hintFx = null;
    updateHud(); dirty();
    return true;
  }
  function snapshot() { return G.arms.map(a => a.slice()); }
  function sameArms(a, b) { for (let i = 0; i < a.length; i++) for (let d = 0; d < 4; d++) if (a[i][d] !== b[i][d]) return false; return true; }
  function pushUndo(before) {
    if (sameArms(before, G.arms)) return;
    G.undo.push(before); if (G.undo.length > 300) G.undo.shift();
    G.moved = true;
    saveCurrent(); updateHud();
  }
  let idleTimer = 0;
  function armIdle() {
    clearTimeout(idleTimer);
    $('#btnHint').classList.remove('nudge');
    idleTimer = setTimeout(() => { if (G && !G.won && !$('#game').classList.contains('hidden')) $('#btnHint').classList.add('nudge'); }, 30000);
  }
  function updateHud() {
    if (!G) return;
    armIdle();
    const l = lit();
    $('#gRemain').textContent = G.empties - l;
    $('#gProg').style.width = (100 * l / Math.max(1, G.empties)) + '%';
    setOff('#btnUndo', !G.undo.length || G.won);
    setOff('#btnReset', l === 0 || G.won);
    setOff('#btnHint', G.won);
  }
  // 押せないときは見た目だけ薄くして、押されたときに自分で判定する
  // （下の tapNow は指の動きを直接見るので、disabled 属性には頼らない）。
  function setOff(sel, off) {
    const b = $(sel); b.classList.toggle('off', !!off); b.setAttribute('aria-disabled', off ? 'true' : 'false');
  }
  function curKey() { return G.info.mode; }
  function saveCurrent() {
    if (!G || G.won) return;
    save.cur[curKey()] = { id: G.info.id, puz: G.puz, arms: G.arms, elapsed: elapsedNow(), hints: G.hints, info: G.info };
    persistSoon();
  }
  function elapsedNow() {
    if (!G) return 0;
    return G.elapsed + (G.tickFrom ? performance.now() - G.tickFrom : 0);
  }
  document.addEventListener('visibilitychange', () => {
    if (!G) return;
    if (document.hidden) { G.elapsed = elapsedNow(); G.tickFrom = 0; saveCurrent(); persist(); }
    else if (!G.won && !$('#game').classList.contains('hidden')) G.tickFrom = performance.now();
  });

  // ================= 盤面の大きさ =================
  function layout(smooth) {
    const wrap = $('#boardWrap');
    const W = wrap.clientWidth, H = wrap.clientHeight;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) {
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    }
    Lay.W = W; Lay.H = H; Lay.dpr = dpr;
    if (!G) return;
    const pad = 6;
    const availH = H - Lay.lift, availW = W - Lay.side;
    const cell = Math.max(12, Math.floor(Math.min((availW - pad * 2) / G.w, (availH - pad * 2) / G.h, 112)));
    Lay.tCell = cell;
    Lay.tOx = Math.round((availW - cell * G.w) / 2);
    Lay.tOy = Math.round((availH - cell * G.h) / 2);
    if (smooth !== true) { Lay.cell = Lay.tCell; Lay.ox = Lay.tOx; Lay.oy = Lay.tOy; }
    dirty();
  }
  // クリアの結果シートが出ている間、完成した盤面が隠れないように場所を空ける。
  // ふつうはシートが下から出るので盤面を上へ寄せる。横向きの低い画面ではシートが右に出るので、左へ寄せる。
  function fitResult(smooth) {
    const s = $('#sheet');
    if (s.classList.contains('hidden') || !s.classList.contains('clear')) return;
    const wr = $('#boardWrap').getBoundingClientRect();
    if (window.matchMedia('(max-height: 520px) and (orientation: landscape)').matches) {
      Lay.lift = 0; Lay.side = Math.max(0, wr.right - (window.innerWidth - s.offsetWidth) + 8);
    } else {
      Lay.side = 0; Lay.lift = Math.max(0, wr.bottom - (window.innerHeight - s.offsetHeight) + 8);
    }
    layout(smooth);
  }
  window.addEventListener('resize', () => { layout(); fitResult(); });
  window.addEventListener('orientationchange', () => setTimeout(() => { layout(); fitResult(); }, 250));

  // ================= 描画 =================
  function dirty() { if (!raf) raf = requestAnimationFrame(draw); }
  function rr(x, y, w, h, r) {
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
    else {
      ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
    }
  }
  function burst(i, n) {
    const s = G.puz.src[i], c = Lay.cell;
    const x = Lay.ox + (s.x + 0.5) * c, y = Lay.oy + (s.y + 0.5) * c;
    for (let k = 0; k < n; k++) {
      const a = Math.random() * Math.PI * 2, v = (0.03 + Math.random() * 0.08) * c / 16;
      G.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, col: G.colors[i].main, r: c * (0.025 + Math.random() * 0.03) });
    }
  }

  function draw(ts) {
    raf = 0;
    if (!G) return;
    const dt = Math.min(48, ts - (lastTs || ts)); lastTs = ts;
    let anim = false;
    if (Lay.cell !== Lay.tCell || Lay.ox !== Lay.tOx || Lay.oy !== Lay.tOy) {
      const e = 1 - Math.exp(-dt / 90);
      Lay.cell += (Lay.tCell - Lay.cell) * e; Lay.ox += (Lay.tOx - Lay.ox) * e; Lay.oy += (Lay.tOy - Lay.oy) * e;
      if (Math.abs(Lay.cell - Lay.tCell) < 0.05 && Math.abs(Lay.ox - Lay.tOx) < 0.3 && Math.abs(Lay.oy - Lay.tOy) < 0.3) { Lay.cell = Lay.tCell; Lay.ox = Lay.tOx; Lay.oy = Lay.tOy; }
      anim = true;
    }
    const { cell: c, ox, oy, dpr } = Lay, w = G.w, h = G.h, puz = G.puz;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, Lay.W, Lay.H);
    const gap = Math.max(1.5, c * 0.045), rad = c * 0.2;
    const ease = 1 - Math.exp(-dt / 42);

    // 腕の見た目を実際の長さへ近づける
    for (let i = 0; i < G.arms.length; i++) for (let d = 0; d < 4; d++) {
      const t = G.arms[i][d], v = G.vis[i][d];
      if (Math.abs(t - v) > 0.012) { G.vis[i][d] = v + (t - v) * ease; anim = true; } else G.vis[i][d] = t;
    }

    // マス
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = puz.kind[y * w + x];
      const px = ox + x * c + gap, py = oy + y * c + gap, sz = c - gap * 2;
      if (k === 2 && G.voids.has(y * w + x)) continue;
      if (k === 2) {
        rr(px, py, sz, sz, rad); ctx.fillStyle = 'rgba(5,7,22,.55)'; ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,.05)'; ctx.lineWidth = 1; ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,.09)';
        const m = c * 0.5; ctx.beginPath();
        ctx.moveTo(px + sz / 2, py + sz / 2 - m * 0.3); ctx.lineTo(px + sz / 2 + m * 0.3, py + sz / 2);
        ctx.lineTo(px + sz / 2, py + sz / 2 + m * 0.3); ctx.lineTo(px + sz / 2 - m * 0.3, py + sz / 2); ctx.closePath(); ctx.fill();
      } else {
        rr(px, py, sz, sz, rad); ctx.fillStyle = '#1a2050'; ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,.055)'; ctx.lineWidth = 1; ctx.stroke();
      }
    }

    // 照らされたマス
    for (let i = 0; i < puz.src.length; i++) {
      const s = puz.src[i];
      for (let d = 0; d < 4; d++) {
        const v = G.vis[i][d]; if (v <= 0.01) continue;
        for (let k = 1; k <= Math.ceil(v - 0.001); k++) {
          const a = clamp(v - (k - 1), 0, 1);
          const px = ox + (s.x + DX[d] * k) * c + gap, py = oy + (s.y + DY[d] * k) * c + gap;
          ctx.globalAlpha = a; rr(px, py, c - gap * 2, c - gap * 2, rad); ctx.fillStyle = G.colors[i].soft; ctx.fill();
        }
      }
    }
    ctx.globalAlpha = 1;

    // クリアの波
    let waveT = -1;
    if (G.won) { waveT = ts - G.winAt; if (waveT < 2200) anim = true; }
    if (waveT >= 0) {
      const f = puz.src[G.winFrom] || puz.src[0];
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        if (puz.kind[y * w + x] === 2) continue;
        const t = (waveT - (Math.abs(x - f.x) + Math.abs(y - f.y)) * 55) / 420;
        if (t <= 0 || t >= 1) continue;
        ctx.globalAlpha = Math.sin(t * Math.PI) * 0.55;
        rr(ox + x * c + gap, oy + y * c + gap, c - gap * 2, c - gap * 2, rad); ctx.fillStyle = '#fff'; ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    // 光のすじ
    ctx.lineCap = 'round';
    for (let pass = 0; pass < 2; pass++) for (let i = 0; i < puz.src.length; i++) {
      const s = puz.src[i], cx = ox + (s.x + 0.5) * c, cy = oy + (s.y + 0.5) * c;
      for (let d = 0; d < 4; d++) {
        const v = G.vis[i][d]; if (v <= 0.01) continue;
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + DX[d] * v * c, cy + DY[d] * v * c);
        if (pass === 0) { ctx.strokeStyle = G.colors[i].glow; ctx.lineWidth = c * 0.5; }
        else { ctx.strokeStyle = G.colors[i].main; ctx.lineWidth = c * 0.24; }
        ctx.stroke();
      }
    }

    // ともしび
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let i = 0; i < puz.src.length; i++) {
      const s = puz.src[i], cx = ox + (s.x + 0.5) * c, cy = oy + (s.y + 0.5) * c;
      const rest = s.n - used(i), done = rest === 0;
      if (G.pulse[i] > 0.01) { G.pulse[i] *= Math.exp(-dt / 170); anim = true; } else G.pulse[i] = 0;
      const sc = 1 + 0.22 * G.pulse[i];
      const sz = c * 0.8 * sc, r2 = c * 0.24;
      if (done) {
        ctx.globalAlpha = 0.28 + 0.3 * G.pulse[i];
        rr(cx - sz * 0.62, cy - sz * 0.62, sz * 1.24, sz * 1.24, r2 * 1.3); ctx.fillStyle = G.colors[i].main; ctx.fill();
        ctx.globalAlpha = 1;
        rr(cx - sz / 2, cy - sz / 2, sz, sz, r2); ctx.fillStyle = G.colors[i].main; ctx.fill();
        ctx.beginPath(); ctx.arc(cx, cy, c * 0.11, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255,255,255,.95)'; ctx.fill();
      } else {
        rr(cx - sz / 2, cy - sz / 2, sz, sz, r2); ctx.fillStyle = '#0b0f2c'; ctx.fill();
        ctx.strokeStyle = G.colors[i].main; ctx.lineWidth = Math.max(2, c * 0.065); ctx.stroke();
        ctx.fillStyle = G.colors[i].text;
        ctx.font = `800 ${Math.round(c * (rest >= 10 ? 0.36 : 0.44))}px ui-rounded, "Hiragino Maru Gothic ProN", system-ui, sans-serif`;
        ctx.fillText(String(rest), cx, cy + c * 0.025);
      }
      if (s.ax) {
        ctx.fillStyle = done ? 'rgba(255,255,255,.95)' : G.colors[i].text;
        const off = sz * 0.36, t = c * 0.085;
        for (const sg of [-1, 1]) {
          ctx.beginPath();
          if (s.ax === 1) { ctx.moveTo(cx + sg * (off + t * 0.6), cy); ctx.lineTo(cx + sg * (off - t * 0.6), cy - t); ctx.lineTo(cx + sg * (off - t * 0.6), cy + t); }
          else { ctx.moveTo(cx, cy + sg * (off + t * 0.6)); ctx.lineTo(cx - t, cy + sg * (off - t * 0.6)); ctx.lineTo(cx + t, cy + sg * (off - t * 0.6)); }
          ctx.closePath(); ctx.fill();
        }
      }
    }

    // あいているマスをタップしたとき：届くともしびを示す
    if (G.candFx) {
      const t = (ts - G.candFx.t0) / 1500;
      if (t >= 1) G.candFx = null;
      else {
        anim = true;
        const a = Math.sin(Math.min(1, t * 4) * Math.PI / 2) * (1 - t);
        const x = G.candFx.c % w, y = (G.candFx.c / w) | 0;
        const tx = ox + (x + 0.5) * c, ty = oy + (y + 0.5) * c;
        ctx.globalAlpha = a;
        ctx.setLineDash([c * 0.1, c * 0.12]);
        for (const i of G.candFx.list) {
          const s = puz.src[i];
          ctx.beginPath(); ctx.moveTo(ox + (s.x + 0.5) * c, oy + (s.y + 0.5) * c); ctx.lineTo(tx, ty);
          ctx.strokeStyle = G.colors[i].main; ctx.lineWidth = c * 0.08; ctx.stroke();
        }
        ctx.setLineDash([]);
        for (const i of G.candFx.list) {
          const s = puz.src[i];
          rr(ox + s.x * c + gap * 0.3, oy + s.y * c + gap * 0.3, c - gap * 0.6, c - gap * 0.6, rad * 1.2);
          ctx.strokeStyle = '#fff'; ctx.lineWidth = Math.max(2, c * 0.05); ctx.stroke();
        }
        rr(ox + x * c + gap, oy + y * c + gap, c - gap * 2, c - gap * 2, rad);
        ctx.strokeStyle = G.candFx.list.length ? '#fff' : '#ff6b81'; ctx.lineWidth = Math.max(2, c * 0.05); ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }

    // 行きづまりの目印
    if (G.stuckFx) {
      const t = (ts - G.stuckFx.t0) / 2400;
      if (t >= 1) G.stuckFx = null;
      else {
        anim = true;
        ctx.globalAlpha = Math.abs(Math.sin(t * Math.PI * 3)) * (1 - t) * 0.9;
        for (const cc of G.stuckFx.cells) {
          rr(ox + (cc % w) * c + gap, oy + ((cc / w) | 0) * c + gap, c - gap * 2, c - gap * 2, rad);
          ctx.strokeStyle = '#ff6b81'; ctx.lineWidth = Math.max(2, c * 0.05); ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }
    }

    // ヒント
    if (G.hintFx) {
      anim = true;
      const f = G.hintFx, s = puz.src[f.i];
      const ph = 0.5 + 0.5 * Math.sin((ts - f.t0) / 190);
      ctx.globalAlpha = 0.45 + 0.55 * ph;
      const grow = c * 0.06 * ph;
      rr(ox + s.x * c - grow, oy + s.y * c - grow, c + grow * 2, c + grow * 2, rad * 1.4);
      ctx.strokeStyle = '#fff'; ctx.lineWidth = Math.max(2.5, c * 0.07); ctx.stroke();
      if (f.cells) for (const cc of f.cells) {
        const x = cc % w, y = (cc / w) | 0;
        rr(ox + x * c + gap, oy + y * c + gap, c - gap * 2, c - gap * 2, rad);
        ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = Math.max(2, c * 0.05); ctx.stroke();
      }
      ctx.globalAlpha = 1;
      if (ts - f.t0 > 6000) G.hintFx = null;
    }

    // はじめての人向け：指の動きの見本
    if (G.tut && !G.won) {
      anim = true;
      const f = G.tut, s = puz.src[f.i];
      const t = ((ts - f.t0) % 1900) / 1900;
      const mv = clamp((t - 0.15) / 0.55, 0, 1), e2 = mv * mv * (3 - 2 * mv);
      const a = t < 0.1 ? t / 0.1 : (t > 0.82 ? Math.max(0, (1 - t) / 0.18) : 1);
      const sx = ox + (s.x + 0.5) * c, sy = oy + (s.y + 0.5) * c;
      const fx = sx + DX[f.d] * f.k * c * e2, fy = sy + DY[f.d] * f.k * c * e2;
      ctx.globalAlpha = a * 0.35; ctx.strokeStyle = '#fff'; ctx.lineWidth = c * 0.2;
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(fx, fy); ctx.stroke();
      ctx.globalAlpha = a * 0.85;
      ctx.beginPath(); ctx.arc(fx, fy, c * 0.24, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255,255,255,.3)'; ctx.fill();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = Math.max(2, c * 0.04); ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // 火花
    if (G.particles.length) {
      anim = true;
      for (let k = G.particles.length - 1; k >= 0; k--) {
        const p = G.particles[k];
        p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.94; p.vy *= 0.94; p.life -= dt / 620;
        if (p.life <= 0) { G.particles.splice(k, 1); continue; }
        ctx.globalAlpha = p.life; ctx.beginPath(); ctx.arc(p.x, p.y, p.r * (0.5 + p.life), 0, Math.PI * 2);
        ctx.fillStyle = p.col; ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    if (anim) dirty();
  }

  // ================= 操作 =================
  function evPos(e) {
    const r = cv.getBoundingClientRect();
    const px = e.clientX - r.left, py = e.clientY - r.top;
    return { px, py, cx: Math.floor((px - Lay.ox) / Lay.cell), cy: Math.floor((py - Lay.oy) / Lay.cell) };
  }
  cv.addEventListener('pointerdown', e => {
    if (!G || G.won || G.drag) return;
    audio();
    const p = evPos(e);
    if (p.cx < 0 || p.cy < 0 || p.cx >= G.w || p.cy >= G.h) return;
    const c = p.cy * G.w + p.cx, kind = G.puz.kind[c];
    let i = -1, d = -1, k0 = 0;
    if (kind === 1) i = G.puz.src.findIndex(s => s.x === p.cx && s.y === p.cy);
    else if (kind === 0 && G.occS[c] >= 0) { i = G.occS[c]; d = G.occD[c]; k0 = G.occK[c]; }
    else if (kind === 0) { showCands(c); return; }
    else return;
    G.drag = { id: e.pointerId, i, d, k0, fromArm: d >= 0, active: false, before: snapshot(), blocked: false, cell: c };
    try { cv.setPointerCapture(e.pointerId); } catch (err) { /* 古い機種 */ }
    e.preventDefault();
  });
  cv.addEventListener('pointermove', e => {
    const g = G && G.drag;
    if (!g || e.pointerId !== g.id || G.won) return;
    const p = evPos(e), s = G.puz.src[g.i], c = Lay.cell;
    const fx = (p.px - Lay.ox) / c - (s.x + 0.5), fy = (p.py - Lay.oy) / c - (s.y + 0.5);
    if (!g.fromArm) {
      const inside = Math.abs(fx) < 0.5 && Math.abs(fy) < 0.5;
      if (inside) {
        if (g.d >= 0 && g.active) setArm(g.i, g.d, 0);
        g.d = -1; return;
      }
      if (g.d < 0) {
        let d = Math.abs(fx) > Math.abs(fy) ? (fx > 0 ? 1 : 3) : (fy > 0 ? 2 : 0);
        if (s.ax === 1) { if (Math.abs(fx) < 0.5) { if (!g.blocked) { sfx.block(); g.blocked = true; } return; } d = fx > 0 ? 1 : 3; }
        if (s.ax === 2) { if (Math.abs(fy) < 0.5) { if (!g.blocked) { sfx.block(); g.blocked = true; } return; } d = fy > 0 ? 2 : 0; }
        g.d = d; g.active = true; g.blocked = false;
      }
    }
    const proj = fx * DX[g.d] + fy * DY[g.d];
    let want = Math.max(0, Math.round(proj));
    if (g.fromArm && !g.active) { if (want === g.k0) return; g.active = true; }
    const mx = maxLen(g.i, g.d);
    if (want > mx) {
      if (!g.blocked && want > G.arms[g.i][g.d] && mx === G.arms[g.i][g.d]) { sfx.block(); g.blocked = true; }
      want = mx;
    } else g.blocked = false;
    if (setArm(g.i, g.d, want)) { G.winFrom = g.i; checkWin(); }
  });
  function endDrag(e) {
    const g = G && G.drag;
    if (!g || (e && e.pointerId !== g.id)) return;
    G.drag = null;
    if (G.won) return;
    if (g.fromArm && !g.active) { setArm(g.i, g.d, g.k0 - 1); }   // 光をタップ：そこから先を消す
    pushUndo(g.before);
    tutorialAdvance();
    checkStuck();
  }
  function checkStuck() {
    if (!G || G.won || lit() === G.empties) return;
    for (let i = 0; i < G.puz.src.length; i++) for (let d = 0; d < 4; d++) if (maxLen(i, d) > G.arms[i][d]) return;
    const cells = [];
    for (let c = 0; c < G.w * G.h; c++) if (G.puz.kind[c] === 0 && G.occS[c] < 0) cells.push(c);
    G.stuckFx = { cells, t0: performance.now() };
    sfx.block(); toast('行きづまり。どこかの光をもどして、考え直してみよう');
    dirty();
  }
  cv.addEventListener('pointerup', endDrag);
  cv.addEventListener('pointercancel', endDrag);
  cv.addEventListener('contextmenu', e => e.preventDefault());
  document.addEventListener('gesturestart', e => e.preventDefault());
  document.addEventListener('dblclick', e => e.preventDefault());

  function candidates(c) {
    const w = G.w, h = G.h, x0 = c % w, y0 = (c / w) | 0, out = [];
    for (let d = 0; d < 4; d++) {
      let x = x0 + DX[d], y = y0 + DY[d], k = 1;
      while (x >= 0 && y >= 0 && x < w && y < h) {
        const kk = G.puz.kind[y * w + x];
        if (kk === 2) break;
        if (kk === 1) {
          const i = G.puz.src.findIndex(s => s.x === x && s.y === y), ax = G.puz.src[i].ax | 0;
          const okAxis = !((ax === 1 && (d & 1) === 0) || (ax === 2 && (d & 1) === 1));
          if (G.puz.src[i].n >= k && okAxis) out.push(i);
          break;
        }
        x += DX[d]; y += DY[d]; k++;
      }
    }
    return out;
  }
  function showCands(c) {
    G.candFx = { c, list: candidates(c), t0: performance.now() };
    sfx.ui(); dirty();
  }

  function checkWin() {
    if (G.won || lit() !== G.empties) return;
    G.won = true; G.winAt = performance.now(); G.drag = null; G.tut = null; G.hintFx = null;
    G.elapsed = elapsedNow(); G.tickFrom = 0;
    hideTip();
    sfx.win(); buzz([20, 40, 30], true);
    for (let i = 0; i < G.puz.src.length; i++) setTimeout(() => { if (G && G.won) { burst(i, 5); G.pulse[i] = 0.8; dirty(); } }, 120 + i * 45);
    updateHud();
    onWin();
  }

  // ================= ヒント =================
  function armCells(i, d, from, to) {
    const s = G.puz.src[i], out = [];
    for (let k = from; k <= to; k++) out.push((s.y + DY[d] * k) * G.w + (s.x + DX[d] * k));
    return out;
  }
  function findHint() {
    const sol = G.puz.sol;
    for (let i = 0; i < sol.length; i++) for (let d = 0; d < 4; d++)
      if (G.arms[i][d] > sol[i][d]) return { type: 'over', i, d, k: sol[i][d] };
    const tr = G.puz.hints || [];
    for (let j = 0; j < tr.length; j += 2) {
      const i = tr[j] >> 2, d = tr[j] & 3, k = tr[j + 1];
      if (G.arms[i][d] < k) return { type: 'ext', i, d, k };
    }
    for (let i = 0; i < sol.length; i++) for (let d = 0; d < 4; d++)
      if (G.arms[i][d] < sol[i][d]) return { type: 'ext', i, d, k: sol[i][d] };
    return null;
  }
  function doHint() {
    if (!G || G.won) return;
    const hnt = findHint(); if (!hnt) return;
    const now = performance.now();
    if (G.hintStage === 0) {
      G.hintStage = 1; G.hints++;
      G.hintFx = { i: hnt.i, t0: now, cells: null };
      sfx.hint();
      toast(hnt.type === 'over' ? 'この灯の光は、のびすぎています' : 'この灯に注目。もう一度押すと答えを見せます');
      dirty(); saveCurrent();
      return;
    }
    const before = snapshot();
    if (hnt.type === 'over') {
      setArm(hnt.i, hnt.d, hnt.k, true); sfx.back();
      toast('のびすぎた光を、もどしました');
      G.hintFx = { i: hnt.i, t0: now, cells: null };
    } else {
      const from = G.arms[hnt.i][hnt.d] + 1;
      setArm(hnt.i, hnt.d, hnt.k, true); sfx.hint();
      toast('ここまでは、かならず のびます');
      G.hintFx = { i: hnt.i, t0: now - 3500, cells: armCells(hnt.i, hnt.d, from, hnt.k) };
    }
    G.hintStage = 0;
    pushUndo(before); dirty();
    G.winFrom = hnt.i; checkWin();
  }

  // ================= はじめての案内 =================
  function setTip(html) { const t = $('#tip'); t.innerHTML = html; t.classList.remove('hidden'); layoutSoon(); }
  function hideTip() { const t = $('#tip'); if (!t.classList.contains('hidden')) { t.classList.add('hidden'); layoutSoon(); } }
  function layoutSoon() { requestAnimationFrame(layout); }
  function setupTutorial() {
    hideTip(); G.tut = null;
    const L = G.info.mode === 'journey' ? G.info.level : 0;
    if (L === 1 && !save.seen.t1) {
      setTip('数字のマスから指でなぞって、光をのばそう');
      const hnt = findHint(); if (hnt && hnt.type === 'ext') G.tut = { i: hnt.i, d: hnt.d, k: hnt.k, t0: performance.now() };
    } else if (L === 2 && !save.seen.t2) {
      setTip('数字は「あと何マスのばせるか」。<br>のびすぎた光は、タップで消せます');
    } else if (L === 3 && !save.seen.t3) {
      setTip('迷ったら、暗いマスをタップ。<br>そこに届く灯が光ります');
    } else if (G.puz.src.some(s => s.ax) && !save.seen.arrow) {
      setTip('◀▶ のついた灯は横だけ、▲▼ は縦だけに光ります');
      save.seen.arrow = 1; persistSoon();
    } else if (G.voids.size && !save.seen.shape) {
      setTip('かたちのある盤面。マスのない所は、光が通れません');
      save.seen.shape = 1; persistSoon();
    } else if (G.puz.kind.some((k, c) => k === 2 && !G.voids.has(c)) && !save.seen.wall) {
      setTip('◆ のマスは岩。光は通りぬけられません');
      save.seen.wall = 1; persistSoon();
    }
  }
  function tutorialAdvance() {
    if (!G || G.info.mode !== 'journey') return;
    if (G.info.level === 1 && G.tut && lit() > 0) {
      G.tut = null;
      setTip('その調子！ すべてのマスを照らせばクリア');
    }
  }

  // ================= 画面の切りかえ =================
  function show(id) {
    for (const s of ['home', 'game']) $('#' + s).classList.toggle('hidden', s !== id);
    if (id === 'home') { if (G) { G.elapsed = elapsedNow(); G.tickFrom = 0; saveCurrent(); persist(); } renderHome(); }
    if (id === 'game') { requestAnimationFrame(layout); }
  }
  let toastTimer = 0;
  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.classList.remove('hidden');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.add('hidden'), 2600);
  }
  function openSheet(html, cls) {
    const s = $('#sheet');
    s.className = 'sheet' + (cls ? ' ' + cls : '');
    s.innerHTML = html;
    $('#scrim').classList.toggle('hidden', cls === 'clear');
    return s;
  }
  function closeSheet() { $('#sheet').classList.add('hidden'); $('#scrim').classList.add('hidden'); }
  $('#scrim').addEventListener('click', closeSheet);

  const fmtTime = ms => { const s = Math.round(ms / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  function dayBefore(str) { const [y, m, d] = str.split('-').map(Number); const t = new Date(y, m - 1, d - 1); return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0'); }

  // 灯のランク（クリア数で上がる）
  const RANKS = [[0, 'ほたる'], [5, 'ろうそく'], [15, 'ちょうちん'], [30, 'ランプ'], [50, 'かがり火'], [80, '灯台'], [120, '星'], [170, '月'], [250, '太陽'], [400, '銀河']];
  function rankOf(n) {
    let r = 0; for (let i = 0; i < RANKS.length; i++) if (n >= RANKS[i][0]) r = i;
    const cur = RANKS[r], nx = RANKS[r + 1];
    return { idx: r, name: cur[1], next: nx ? nx[1] : null, need: nx ? nx[0] - n : 0, pct: nx ? (n - cur[0]) / (nx[0] - cur[0]) * 100 : 100 };
  }
  function rankHtml() {
    const r = rankOf(save.stats.clears);
    return `<div class="row"><span class="name">${r.name}</span><span class="cnt">クリア ${save.stats.clears}</span></div>
      <div class="bar"><i style="width:${r.pct.toFixed(1)}%"></i></div>
      <div class="next">${r.next ? `あと ${r.need} 問で「${r.next}」` : 'いちばん明るい灯になりました'}</div>`;
  }

  function renderHome() {
    $('#rank').innerHTML = rankHtml();
    const L = save.journey.level, cur = save.cur.journey;
    const resuming = cur && cur.id === journeyId(L) && cur.arms && cur.arms.some(a => a[0] + a[1] + a[2] + a[3] > 0);
    $('#journeyTitle').textContent = L === 1 && !resuming ? 'はじめる' : (resuming ? 'つづきから' : '旅をつづける');
    const js = journeySpec(L, save.settings.pace);
    $('#journeySub').textContent = `レベル ${L} ・ ${js.w}×${js.h}${extras(js)}`;
    const t = today(), dn = save.daily.done[t];
    const alive = save.daily.last === t || save.daily.last === dayBefore(t);
    const st = alive ? save.daily.streak : 0;
    $('#dailySub').textContent = dn ? `クリア済み ${fmtTime(dn.time)} ・ ${st}日つづいています` : (st > 0 ? `${st}日つづいています。今日も1問` : 'みんな同じ問題。1日1問');
    getJourney(L); // 先に作っておく
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const standalone = navigator.standalone === true || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
    $('#a2hs').classList.toggle('hidden', !(ios && !standalone && !save.seen.a2hs));
  }

  // ================= 各モードの開始 =================
  const journeyId = L => 'j' + L + 'p' + save.settings.pace;
  function loadingOn() { G = null; ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height); $('#loading').classList.remove('hidden'); hideTip(); }
  let startToken = 0;
  function startJourney() {
    const L = save.journey.level, id = journeyId(L), tok = ++startToken;
    show('game'); closeSheet();
    const cur = save.cur.journey;
    const info = p => { const s = journeySpec(L, save.settings.pace); const m = (s.mode === 'expert' && p && p.meta && p.meta.tier === 0) ? 'hard' : s.mode; return { mode: 'journey', id, level: L, title: 'レベル ' + L, sub: MODE_NAME[m] + extras(s), bk: `${s.w}x${s.h}|${m}|${extras(s)}` }; };
    if (cur && cur.id === id && cur.puz) { startPuzzle(cur.puz, info(cur.puz), cur); getJourney(L + 1); return; }
    loadingOn();
    getJourney(L).then(p => { if (tok !== startToken) return; startPuzzle(p, info(p)); saveCurrent(); getJourney(L + 1); });
  }
  function startDaily() {
    const t = today(), id = 'd' + t, tok = ++startToken;
    show('game'); closeSheet();
    const info = { mode: 'daily', id, title: '今日の一問', sub: t.slice(5).replace('-', '/') + ' ・ むずかしい' };
    const cur = save.cur.daily;
    if (cur && cur.id === id && cur.puz) { startPuzzle(cur.puz, info, cur); return; }
    loadingOn();
    gen(fullSpec({ w: 7, h: 7, mode: 'hard', walls: 0 }, true), E.hashSeed('tomoshibi-daily:' + t)).then(p => { if (tok !== startToken) return; startPuzzle(p, info); saveCurrent(); });
  }
  function startFree(fresh) {
    const f = save.free, tok = ++startToken;
    const [w, h] = f.size.split('x').map(Number);
    const shp = (f.shape && f.shape !== 'none' && w >= 5 && h >= 5) ? f.shape : null;
    const gim = f.gim || 'none';
    const fs = { w, h, mode: f.mode, shape: shp, walls: (gim === 'rock' || gim === 'both') ? Math.max(1, Math.round(w * h * 0.07)) : 0, axis: (gim === 'arrow' || gim === 'both') ? 0.7 : 0 };
    const id = 'f' + f.size + f.mode + (shp || '') + gim;
    show('game'); closeSheet();
    const info = { mode: 'free', id, title: '自由に遊ぶ', sub: `${w}×${h} ・ ${MODE_NAME[f.mode]}${extras(fs)}`, bk: `${w}x${h}|${f.mode}|${extras(fs)}` };
    const cur = save.cur.free;
    if (!fresh && cur && cur.id === id && cur.puz) { startPuzzle(cur.puz, info, cur); return; }
    loadingOn();
    f.n = (f.n | 0) + 1; persistSoon();
    gen(fullSpec(fs), (Math.random() * 4294967296) >>> 0).then(p => {
      if (tok !== startToken) return;
      if (f.mode === 'expert' && p.meta && p.meta.tier === 0) info.sub = info.sub.replace(MODE_NAME.expert, MODE_NAME.hard);
      startPuzzle(p, info); saveCurrent();
    });
  }

  // ================= クリア =================
  function onWin() {
    const info = G.info, time = G.elapsed, hints = G.hints;
    const before = rankOf(save.stats.clears);
    let first = true;
    if (info.mode === 'daily') {
      const t = today();
      if (save.daily.done[t]) first = false;
      else {
        save.daily.streak = (save.daily.last === dayBefore(t)) ? save.daily.streak + 1 : 1;
        save.daily.last = t;
        save.daily.done = { [t]: { time, hints } };
      }
    }
    if (first) { save.stats.clears++; if (!hints) { save.stats.noHint++; save.stats.nh = (save.stats.nh | 0) + 1; } else save.stats.nh = 0; }
    if (info.mode === 'journey') {
      if (info.level === 1) save.seen.t1 = 1;
      if (info.level === 2) save.seen.t2 = 1;
      if (info.level === 3) save.seen.t3 = 1;
      save.journey.level = info.level + 1;
      getJourney(save.journey.level);
    }
    let best = null;
    if (info.bk && !hints) {
      const prev = save.best[info.bk] || 0;
      best = { prev, isNew: !!prev && time < prev };
      if (!prev || time < prev) save.best[info.bk] = Math.round(time);
    }
    delete save.cur[info.mode];
    persist();
    const after = rankOf(save.stats.clears);
    const up = after.idx > before.idx;
    setTimeout(() => { if (G && G.won && G.info === info) showResult(info, time, hints, after, up, best); }, 1050);
  }
  function showResult(info, time, hints, rank, up, best) {
    const bestNote = best && best.isNew ? 'タイム ・ 新記録' : (best && best.prev ? 'タイム ・ ベスト ' + fmtTime(best.prev) : 'タイム');
    const praise = hints ? 'クリア！' : ['おみごと！', 'クリア！', 'すばらしい！', 'あざやか！'][(Math.random() * 4) | 0];
    let nextLabel = '<span class="t">もう1問</span>';
    if (info.mode === 'journey') {
      const ns = journeySpec(save.journey.level, save.settings.pace);
      nextLabel = `<span class="t">つぎへ</span><span class="s">レベル ${save.journey.level} ・ ${ns.w}×${ns.h} ${MODE_NAME[ns.mode]}${extras(ns)}</span>`;
    }
    let html = `<h2 class="gold">${praise}</h2>
      <p class="lead">${info.title}${info.sub ? ' ・ ' + info.sub : ''}</p>
      <div class="stats"><div><b>${fmtTime(time)}</b><span>${bestNote}</span></div>
      <div><b>${hints ? hints + '回' : 'なし'}</b><span>ヒント</span></div>
      ${info.mode === 'daily' ? `<div><b>${save.daily.streak}日</b><span>れんぞく</span></div>` : ((save.stats.nh | 0) >= 2 && !hints ? `<div><b>${save.stats.nh}連続</b><span>ノーヒント</span></div>` : `<div><b>${save.stats.clears}</b><span>クリア数</span></div>`)}</div>
      <div class="rank slim">${rankHtml()}</div>
      ${up ? `<div class="newrank">灯が「${rank.name}」になりました</div>` : ''}
      <div class="actions">`;
    if (info.mode === 'daily') {
      html += `<button class="btn primary center" data-act="share"><span class="t">結果をシェア</span></button>
        <div class="row2"><button class="btn center" data-act="journey"><span class="t">旅へ</span></button><button class="btn center" data-act="home"><span class="t">ホーム</span></button></div>`;
    } else {
      html += `<button class="btn primary center" data-act="next">${nextLabel}</button>
        <button class="link" data-act="home">ホームへもどる</button>`;
    }
    html += '</div>';
    const s = openSheet(html, 'clear');
    fitResult(true);
    s.onclick = e => {
      const b = e.target.closest('[data-act]'); if (!b) return;
      const act = b.dataset.act; sfx.ui();
      if (act === 'next') { if (info.mode === 'journey') startJourney(); else startFree(true); }
      else if (act === 'journey') startJourney();
      else if (act === 'home') { closeSheet(); Lay.lift = 0; Lay.side = 0; show('home'); }
      else if (act === 'share') shareDaily(time, hints);
    };
  }
  function shareDaily(time, hints) {
    const t = today().slice(5).replace('-', '/');
    const text = `トモシビ 今日の一問 ${t}\nタイム ${fmtTime(time)} ・ ${hints ? 'ヒント' + hints + '回' : 'ノーヒント'} ・ ${save.daily.streak}日れんぞく`;
    const link = document.querySelector('link[rel=canonical]'), url = link ? link.href : '';
    if (navigator.share) navigator.share(url ? { text, url } : { text }).catch(() => {});
    else if (navigator.clipboard) navigator.clipboard.writeText(url ? text + '\n' + url : text).then(() => toast('結果をコピーしました'), () => toast('コピーできませんでした'));
  }

  // ================= シート：自由に遊ぶ・設定・遊び方 =================
  function openFree() {
    const f = save.free;
    const html = `<h2>自由に遊ぶ</h2><p class="lead">何問でも、その場で作ります</p>
      <h3>大きさ</h3><div class="chips" data-g="size">${FREE_SIZES.map(s => `<button class="chip${s === f.size ? ' on' : ''}" data-v="${s}">${s.replace('x', '×')}</button>`).join('')}</div>
      <h3>難しさ</h3><div class="chips" data-g="mode">${MODE_ORDER.map(m => `<button class="chip${m === f.mode ? ' on' : ''}" data-v="${m}">${MODE_NAME[m]}</button>`).join('')}</div>
      <h3>しかけ</h3><div class="chips" data-g="gim">${Object.keys(GIM_NAME).map(m => `<button class="chip${m === (f.gim || 'none') ? ' on' : ''}" data-v="${m}">${GIM_NAME[m]}</button>`).join('')}</div>
      <h3>かたち</h3><div class="chips" data-g="shape">${['none'].concat(SHAPES).map(m => `<button class="chip${m === (f.shape || 'none') ? ' on' : ''}" data-v="${m}">${SHAPE_NAME[m]}</button>`).join('')}</div>
      <p class="note">「たつじん」は、一手先を読む必要がある問題です。どの難しさでも、当てずっぽうは要りません。かたちは 5×5 以上で使えます。</p>
      <div class="actions"><button class="btn primary center" data-act="go"><span class="t">この設定で遊ぶ</span></button></div>`;
    const s = openSheet(html);
    s.onclick = e => {
      const chip = e.target.closest('.chip');
      if (chip) {
        const g = chip.parentNode.dataset.g; save.free[g] = chip.dataset.v; persistSoon(); sfx.ui();
        chip.parentNode.querySelectorAll('.chip').forEach(c => c.classList.toggle('on', c === chip));
        return;
      }
      if (e.target.closest('[data-act="go"]')) { sfx.ui(); startFree(false); }
    };
  }
  function openSettings() {
    const st = save.settings;
    const html = `<h2>設定</h2>
      <h3>音</h3><div class="chips" data-g="sound"><button class="chip${st.sound ? ' on' : ''}" data-v="1">あり</button><button class="chip${!st.sound ? ' on' : ''}" data-v="0">なし</button></div>
      <h3>旅のペース</h3><div class="chips" data-g="pace">${PACE_NAME.map((n, i) => `<button class="chip${i === st.pace ? ' on' : ''}" data-v="${i}">${n}</button>`).join('')}</div>
      <p class="note">ペースは、旅で出てくる盤面の大きさと難しさを変えます。いつでも変えられます。</p>
      <h3>きろく</h3>
      <div class="stats"><div><b>${save.stats.clears}</b><span>クリア数</span></div><div><b>${save.stats.noHint}</b><span>ノーヒント</span></div><div><b>${save.daily.streak}日</b><span>今日の一問</span></div></div>
      <div class="actions"><button class="btn center" data-act="close"><span class="t">とじる</span></button>
      <button class="link" data-act="wipe">記録を消して最初から</button></div>`;
    const s = openSheet(html);
    s.onclick = e => {
      const chip = e.target.closest('.chip');
      if (chip) {
        const g = chip.parentNode.dataset.g, v = +chip.dataset.v;
        if (g === 'sound') st.sound = !!v; else st.pace = v;
        persist();
        chip.parentNode.querySelectorAll('.chip').forEach(c => c.classList.toggle('on', c === chip));
        sfx.ui(); renderHome();
        return;
      }
      if (e.target.closest('[data-act="close"]')) closeSheet();
      const wipe = e.target.closest('[data-act="wipe"]');
      if (wipe) {
        if (wipe.dataset.sure) { try { localStorage.removeItem(KEY); } catch (err) { /* 消せなくても続行 */ } save = load(); for (const k in prefetch) delete prefetch[k]; closeSheet(); renderHome(); toast('最初の状態にもどしました'); }
        else { wipe.dataset.sure = '1'; wipe.textContent = 'もう一度押すと、すべて消えます'; }
      }
    };
  }
  function openHow() {
    const html = `<h2>遊び方</h2>
      <div class="how">
        <div class="step"><span class="num">1</span><span>数字のマス（灯）から指でなぞって、上下左右に光をのばします。</span></div>
        <div class="step"><span class="num">2</span><span>数字は「あと何マスのばせるか」。4方向の合計で、ちょうど使い切ります。</span></div>
        <div class="step"><span class="num">3</span><span>光どうしは重なれません。すべてのマスを照らせばクリア。</span></div>
        <div class="step"><span class="num">4</span><span>光をタップすると、そこから先が消えます。暗いマスをタップすると、届く灯がわかります。</span></div>
        <div class="step"><span class="num">＋</span><span>旅を進めると、岩（光が通れない）、矢じるしの灯（横だけ・縦だけに光る）、かたちのある盤面が出てきます。</span></div>
      </div>
      <p class="note">答えはいつも1つだけ。当てずっぽうなしで、理屈だけで解けるように作られています。時間制限はありません。</p>
      <div class="actions"><button class="btn center" data-act="close"><span class="t">とじる</span></button></div>`;
    const s = openSheet(html);
    s.onclick = e => { if (e.target.closest('[data-act="close"]')) closeSheet(); };
  }

  // ================= ボタン =================
  const tap = (sel, fn) => $(sel).addEventListener('click', e => { if (e.currentTarget.classList.contains('off')) return; audio(); sfx.ui(); fn(); });
  tap('#btnJourney', startJourney);
  tap('#btnDaily', startDaily);
  tap('#btnFree', openFree);
  tap('#btnHow', openHow);
  tap('#btnSet', openSettings);
  // ゲーム中の3つのボタンは、指を離した瞬間に効かせる。
  // 盤面をすばやく大きくなぞった直後のタップでは、ブラウザが click を出さないことがあるため。
  const tapNow = (sel, fn) => {
    const b = $(sel); let downId = null, last = -1e9;
    const run = () => { if (b.classList.contains('off')) return; audio(); sfx.ui(); fn(); };
    b.addEventListener('pointerdown', e => { downId = e.pointerId; });
    b.addEventListener('pointercancel', () => { downId = null; });
    b.addEventListener('pointerup', e => {
      if (e.pointerId !== downId) return;
      downId = null;
      const r = b.getBoundingClientRect();   // 指をボタンの外へずらして離したら、取り消し
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return;
      last = performance.now(); run();
    });
    b.addEventListener('click', () => { if (performance.now() - last > 700) run(); });   // キーボードなど
  };
  tapNow('#btnBack', () => { closeSheet(); Lay.lift = 0; Lay.side = 0; startToken++; show('home'); });
  tapNow('#btnUndo', () => {
    if (!G || G.won || !G.undo.length) return;
    G.arms = G.undo.pop(); rebuildOcc(); G.hintStage = 0; G.hintFx = null; updateHud(); saveCurrent(); dirty();
  });
  tapNow('#btnReset', () => {
    if (!G || G.won || lit() === 0) return;
    const before = snapshot();
    G.arms = G.puz.src.map(() => [0, 0, 0, 0]); rebuildOcc(); G.hintStage = 0; G.hintFx = null;
    pushUndo(before); updateHud(); dirty();
    toast('やり直しました（「もどす」で元にもどせます）');
  });
  tapNow('#btnHint', doHint);
  tap('#a2hsClose', () => { save.seen.a2hs = 1; persist(); $('#a2hs').classList.add('hidden'); });

  // ================= 起動 =================
  initWorker();
  renderHome();
  if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) {
    window.addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(() => {}); });
  }
  // 確かめ用（画面からは使わない）
  window.__tomo = { get G() { return G; }, get lay() { return Lay; }, save: () => save, maxLen, checkStuck, setArm: (i, d, l) => { const b = snapshot(); setArm(i, d, l); pushUndo(b); checkWin(); }, solve() { const b = snapshot(); G.puz.sol.forEach((a, i) => a.forEach((l, d) => setArm(i, d, l, true))); pushUndo(b); checkWin(); } };
})();
