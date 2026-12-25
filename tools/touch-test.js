// 指のタッチを模擬して、実際の画面を最初から何面も解く。
// 使い方: node touch-test.js <ブラウザのexe> <一時プロフィール> <URL> <面の数> <幅> <高さ> <倍率>
const { spawn } = require('child_process');
const [exe, profile, url, nLevels = '8', W = '440', H = '956', DPR = '3'] = process.argv.slice(2);
const port = 9378;
const sleep = ms => new Promise(r => setTimeout(r, ms));
let step = 'start', OUT = null, PROBE = null;
setTimeout(async () => {
  let probe = 'no probe';
  if (PROBE) probe = await Promise.race([PROBE().then(v => v, e => 'probe error ' + e.message), new Promise(r => setTimeout(() => r('ページが応答しない'), 4000))]);
  console.log(JSON.stringify({ hungAt: step, probe, levels: OUT && OUT.levels, extra: OUT && OUT.extra })); try { child.kill(); } catch (e) {} process.exit(0);
}, +(process.env.WATCH || 60000));
const DX = [0, 1, 0, -1], DY = [-1, 0, 1, 0];

const child = spawn(exe, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
  '--no-first-run', '--no-default-browser-check',
  // 画面が消えている・隠れているときでも描画を止めない
  '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--disable-features=CalculateNativeWinOcclusion',
  // 窓の大きさ：大きい画面（iPad 横など）は合わせないと描画が進まない。小さい画面は逆に、合わせると止まることがある（NOWIN=1 で外す）
  ...(process.env.NOWIN ? [] : [`--window-size=${W},${H}`]), 'about:blank'], { stdio: 'ignore' });

(async () => {
  let ver;
  for (let i = 0; i < 60; i++) { try { ver = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); break; } catch (e) { await sleep(250); } }
  if (!ver) throw new Error('ブラウザにつながらない');
  const ws = new WebSocket(ver.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const pending = new Map(); const logs = [];
  ws.onmessage = m => {
    const d = JSON.parse(m.data);
    if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); return; }
    if (d.method === 'Log.entryAdded' && d.params.entry.level === 'error') logs.push(d.params.entry.text);
    if (d.method === 'Runtime.exceptionThrown') logs.push('例外: ' + (d.params.exceptionDetails.exception && d.params.exceptionDetails.exception.description || d.params.exceptionDetails.text));
  };
  const send = (method, params = {}, sessionId) => new Promise(res => {
    const i = ++id; pending.set(i, res);
    ws.send(JSON.stringify(Object.assign({ id: i, method, params }, sessionId ? { sessionId } : {})));
  });
  const pageT = (await send('Target.getTargets')).result.targetInfos.find(t => t.type === 'page');
  const P = (await send('Target.attachToTarget', { targetId: pageT.targetId, flatten: true })).result.sessionId;
  const ev = async expr => {
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }, P);
    if (r.result.exceptionDetails) throw new Error((r.result.exceptionDetails.exception && r.result.exceptionDetails.exception.description) || r.result.exceptionDetails.text);
    return r.result.result.value;
  };
  for (const d of ['Page', 'Runtime', 'Log']) await send(d + '.enable', {}, P);
  await send('Emulation.setDeviceMetricsOverride', { width: +W, height: +H, deviceScaleFactor: +DPR, mobile: true }, P);
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 }, P);
  await send('Emulation.setUserAgentOverride', { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1' }, P);

  PROBE = () => ev(`(() => { const s = document.querySelector('#sheet'), b = s.querySelector('[data-act=next]'), r = s.getBoundingClientRect(), br = b && b.getBoundingClientRect(); const L = window.__tomo.lay;
    return JSON.stringify({ vw: innerWidth, vh: innerHeight, sheet: [r.left, r.top, r.width, r.height].map(Math.round), sheetCls: s.className, btn: br && [br.left, br.top, br.width, br.height].map(Math.round), lay: [L.cell, L.tCell, L.ox, L.oy, L.lift].map(Math.round), won: window.__tomo.G.won }); })()`);
  const touch = (type, pts) => send('Input.dispatchTouchEvent', { type, touchPoints: pts }, P);
  const tap = async (x, y) => { await touch('touchStart', [{ x, y, id: 1 }]); await sleep(40); await touch('touchEnd', []); await sleep(60); };
  const drag = async (x0, y0, x1, y1, steps = 6) => {
    await touch('touchStart', [{ x: x0, y: y0, id: 1 }]);
    for (let s = 1; s <= steps; s++) { await touch('touchMove', [{ x: x0 + (x1 - x0) * s / steps, y: y0 + (y1 - y0) * s / steps, id: 1 }]); await sleep(12); }
    await touch('touchEnd', []); await sleep(30);
  };
  const center = sel => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height }; })()`);
  const tapSel = async sel => { const c = await center(sel); if (!c) throw new Error('見つからない: ' + sel); await tap(c.x, c.y); };
  const state = () => ev(`(() => { const T = window.__tomo, G = T.G; if (!G) return null; const r = document.querySelector('#board').getBoundingClientRect(); const L = T.lay;
    return { w: G.w, h: G.h, won: !!G.won, src: G.puz.src, sol: G.puz.sol, arms: G.arms, kind: Array.from(G.puz.kind), drag: !!G.drag, seed: G.puz.seed,
      left: r.left, top: r.top, ox: L.ox, oy: L.oy, cell: L.cell, settled: Math.abs(L.cell - L.tCell) < 0.01 && Math.abs(L.oy - L.tOy) < 0.01,
      title: document.querySelector('#gTitle').textContent, sub: document.querySelector('#gSub').textContent,
      scroll: window.scrollY + document.scrollingElement.scrollTop, cancels: window.__cancels | 0, touches: window.__touchDowns | 0 }; })()`);
  const cellXY = (st, x, y) => ({ x: st.left + st.ox + (x + 0.5) * st.cell, y: st.top + st.oy + (y + 0.5) * st.cell });
  const waitFor = async (fn, ms = 6000) => { const t0 = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) return null; await sleep(120); } };
  const ready = () => waitFor(async () => { const s = await state(); return s && !s.won && s.settled ? s : null; });

  const out = { size: `${W}x${H}@${DPR}`, levels: [], extra: {} }; OUT = out;
  await send('Page.navigate', { url }, P);
  await sleep(2500);
  await ev(`(() => { window.__cancels = 0; window.__touchDowns = 0; const cv = document.querySelector('#board');
    cv.addEventListener('pointercancel', () => window.__cancels++); cv.addEventListener('pointerdown', e => { if (e.pointerType === 'touch') window.__touchDowns++; }); })()`);
  out.a2hsNote = await ev(`(() => { const e = document.querySelector('#a2hs'); return e ? !e.classList.contains('hidden') && e.offsetParent !== null : null; })()`);
  await tapSel('#btnJourney');

  for (let n = 0; n < +nLevels; n++) {
    step = 'ready ' + n;
    let st = await ready();
    if (!st) { out.levels.push({ n, error: '盤面が出ない' }); break; }
    const rec = { title: st.title, sub: st.sub, board: st.w + 'x' + st.h, cell: Math.round(st.cell) };

    step = 'extras ' + n + ' ' + st.w + 'x' + st.h + ' cell' + Math.round(st.cell) + ' seed' + st.seed;
    if (n === 3) { // 追加の確かめ：切る・もどす・2本指・暗いマスのタップ
      const x = {};
      let i = st.src.findIndex((s, k) => st.sol[k].some(l => l >= 2)), d = st.sol[i].findIndex(l => l >= 2), L = st.sol[i][d], s = st.src[i];
      let a = cellXY(st, s.x, s.y), b = cellXY(st, s.x + DX[d] * L, s.y + DY[d] * L);
      await drag(a.x, a.y, b.x, b.y);
      x.drawn = (await state()).arms[i][d] === L;
      const c2 = cellXY(st, s.x + DX[d] * 2, s.y + DY[d] * 2);
      await tap(c2.x, c2.y);
      x.cutTo1 = (await state()).arms[i][d] === 1;
      await tapSel('#btnUndo');
      x.undoRestores = (await state()).arms[i][d] === L;
      await tapSel('#btnReset'); await sleep(150);
      x.resetClears = (await state()).arms.every(r => r.every(v => v === 0));
      // 2本指：なぞっている途中に別の指が盤面に触れても、最初の指のなぞりが続く
      await touch('touchStart', [{ x: a.x, y: a.y, id: 1 }]);
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      await touch('touchMove', [{ x: mid.x, y: mid.y, id: 1 }]);
      const other = cellXY(st, st.w - 1 - s.x, st.h - 1 - s.y);
      await touch('touchStart', [{ x: mid.x, y: mid.y, id: 1 }, { x: other.x, y: other.y, id: 2 }]);
      await touch('touchMove', [{ x: b.x, y: b.y, id: 1 }, { x: other.x + 8, y: other.y + 8, id: 2 }]);
      await touch('touchEnd', [{ x: b.x, y: b.y, id: 1 }]);
      await touch('touchEnd', []); await sleep(60);
      const s2 = await state();
      x.twoFingers = s2.arms[i][d] === L && !s2.drag;
      await tapSel('#btnReset'); await sleep(150);
      x.reset2 = (await state()).arms.every(r => r.every(v => v === 0)); x.lamp = i + ':' + d + ':' + L;
      step += ' >diag';
      // 斜めに大きくなぞっても画面が動かない
      await drag(a.x, a.y, a.x + 30, a.y + 300, 10);
      x.noScroll = (await state()).scroll === 0;
      await sleep(800); await tapSel('#btnReset'); await sleep(150);
      step += ' >fast';
      // すばやく大きくなぞった「直後」のタップが効くか（もどす・やり直す・ヒント）
      const far = { x: a.x + DX[d] * 330, y: a.y + DY[d] * 330 };
      await drag(a.x, a.y, far.x, far.y, 10);
      x.fastDrawn = (await state()).arms[i][d];
      await tapSel('#btnUndo'); await sleep(120);
      x.undoRightAfterDrag = (await state()).arms[i][d] === 0;
      await drag(a.x, a.y, far.x, far.y, 10);
      await tapSel('#btnReset'); await sleep(120);
      x.resetRightAfterDrag = (await state()).arms.every(r => r.every(v => v === 0));
      await drag(a.x, a.y, far.x, far.y, 10);
      await tapSel('#btnHint'); await sleep(150);
      x.hintRightAfterDrag = await ev('!!window.__tomo.G.hintFx || window.__tomo.G.hints > 0');
      await sleep(800); await tapSel('#btnReset'); await sleep(150);
      x.clearedBeforeSolve = (await state()).arms.every(r => r.every(v => v === 0));
      step += ' >slide';
      // 指をボタンの外へずらして離したら、取り消しになる
      await drag(a.x, a.y, b.x, b.y);
      const ub = await center('#btnUndo');
      await touch('touchStart', [{ x: ub.x, y: ub.y, id: 1 }]); await sleep(30);
      await touch('touchMove', [{ x: ub.x, y: ub.y - 160, id: 1 }]); await sleep(30);
      await touch('touchEnd', []); await sleep(120);
      x.slideOffCancels = (await state()).arms[i][d] === L;
      await sleep(700); await tapSel('#btnReset'); await sleep(150);
      step += ' >cand';
      // 暗いマスをタップ → 届く灯の表示
      const emptyC = st.kind.findIndex(k => k === 0);
      const e = cellXY(st, emptyC % st.w, Math.floor(emptyC / st.w));
      await tap(e.x, e.y);
      x.candShown = await ev(`!!(window.__tomo.G.candFx)`);
      out.extra = x;
      st = await ready();
    }

    step = 'solve ' + n + ' ' + st.w + 'x' + st.h + ' seed' + st.seed;
    for (let i = 0; i < st.src.length; i++) for (let d = 0; d < 4; d++) {
      const L = st.sol[i][d]; if (!L) continue;
      step = 'solve ' + n + ' arm ' + i + ':' + d;
      const s = st.src[i], a = cellXY(st, s.x, s.y), b = cellXY(st, s.x + DX[d] * L, s.y + DY[d] * L);
      await drag(a.x, a.y, b.x, b.y);
    }
    step = 'waitwin ' + n;
    let won = await waitFor(async () => { const s = await state(); return s.won ? s : null; }, 1500);
    if (!won) { // どの光が引けなかったかを記録して、もう一度だけ引いてみる
      const now = await state(); const miss = [];
      for (let i = 0; i < st.src.length; i++) for (let d = 0; d < 4; d++) if (now.arms[i][d] !== st.sol[i][d]) miss.push({ i, d, want: st.sol[i][d], got: now.arms[i][d] });
      rec.miss = { miss, geomBefore: [st.left, st.top, st.ox, st.oy, st.cell].map(Math.round), geomNow: [now.left, now.top, now.ox, now.oy, now.cell].map(Math.round), drag: now.drag, sameSeed: now.seed === st.seed, tip: await ev("(() => { const t = document.querySelector('#tip'); return t.classList.contains('hidden') ? '' : t.textContent; })()") };
      for (const m of miss) { const s = now.src[m.i], a = cellXY(now, s.x, s.y), b = cellXY(now, s.x + DX[m.d] * m.want, s.y + DY[m.d] * m.want); await sleep(150); await drag(a.x, a.y, b.x, b.y); }
      won = await waitFor(async () => { const s = await state(); return s.won ? s : null; }, 1500);
      rec.wonAfterRetry = !!won;
    }
    const fin = won || await state();
    rec.won = !!won;
    rec.match = JSON.stringify(fin.arms) === JSON.stringify(fin.sol);
    if (!won) { rec.arms = JSON.stringify(fin.arms); rec.sol = JSON.stringify(fin.sol); rec.src = JSON.stringify(fin.src); rec.kind = fin.kind.join(''); rec.cand = await ev('JSON.stringify(window.__tomo.G.candFx||null)'); rec.toast = await ev("document.querySelector('#toast').textContent"); }
    out.levels.push(rec);
    if (!won) break;
    step = 'sheet ' + n;
    const btn = await waitFor(() => center('#sheet:not(.hidden) [data-act="next"]'), 6000);
    if (!btn) { rec.error = '「つぎへ」が出ない'; break; }
    step = 'sheet ' + n + ' fits';
    await sleep(500);
    const fits = await ev(`(() => { const s = document.querySelector('#sheet').getBoundingClientRect(), T = window.__tomo, L = T.lay, r = document.querySelector('#board').getBoundingClientRect();
      const bottom = r.top + L.tOy + T.G.h * L.tCell; return { sheetTop: Math.round(s.top), boardBottom: Math.round(bottom), sheetBottom: Math.round(s.bottom), vh: innerHeight }; })()`);
    rec.boardAboveSheet = fits.boardBottom <= fits.sheetTop + 1; rec.sheetInScreen = fits.sheetBottom <= fits.vh + 1;
    step = 'sheet ' + n + ' center';
    const b2 = await center('#sheet:not(.hidden) [data-act="next"]');
    step = 'sheet ' + n + ' tap ' + Math.round(b2.x) + ',' + Math.round(b2.y);
    await tap(b2.x, b2.y);
    step = 'sheet ' + n + ' tapped';
    await sleep(350);
  }
  const end = await state();
  out.pointerCancels = end.cancels; out.touchPointerDowns = end.touches; out.scroll = end.scroll;
  out.saved = await ev(`(() => { const s = JSON.parse(localStorage.getItem('tomoshibi.v1') || '{}'); return { level: s.journey && s.journey.level, clears: s.stats && s.stats.clears }; })()`);
  out.errors = logs;
  console.log(JSON.stringify(out, null, 1));
  await send('Browser.close'); await sleep(400);
})().catch(e => { console.log('失敗: ' + (e && e.stack || e)); }).finally(() => { try { child.kill(); } catch (e) {} setTimeout(() => process.exit(0), 300); });
