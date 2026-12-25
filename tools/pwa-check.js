// 公開URLを、裏で動かしたブラウザで開き、PWA として動くか確かめる。
// 使い方: node pwa-check.js <ブラウザのexe> <一時プロフィールのフォルダ> <URL>
const { spawn } = require('child_process');
const [exe, profile, url] = process.argv.slice(2);
const port = 9377;
const sleep = ms => new Promise(r => setTimeout(r, ms));

const child = spawn(exe, [
  '--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
  '--no-first-run', '--no-default-browser-check', '--window-size=440,956', 'about:blank'
], { stdio: 'ignore' });

(async () => {
  let ver;
  for (let i = 0; i < 60; i++) {
    try { ver = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); break; } catch (e) { await sleep(250); }
  }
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
  const targets = async () => (await send('Target.getTargets')).result.targetInfos;
  const attach = async t => (await send('Target.attachToTarget', { targetId: t.targetId, flatten: true })).result.sessionId;

  const pageT = (await targets()).find(t => t.type === 'page');
  const P = await attach(pageT);
  const ev = async expr => {
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }, P);
    if (r.result.exceptionDetails) return { exception: (r.result.exceptionDetails.exception && r.result.exceptionDetails.exception.description) || r.result.exceptionDetails.text };
    return r.result.result.value;
  };
  for (const d of ['Page', 'Runtime', 'Log', 'Network']) await send(d + '.enable', {}, P);

  const out = {};
  await send('Page.navigate', { url }, P);
  await sleep(7000);
  out.first = await ev(`(async () => {
    const reg = await navigator.serviceWorker.getRegistration();
    const keys = await caches.keys();
    const c = keys.length ? await (await caches.open(keys[0])).keys() : [];
    const man = await fetch(document.querySelector('link[rel=manifest]').href).then(r => r.json());
    return { href: location.href, secure: isSecureContext, scope: reg && reg.scope, state: reg && reg.active && reg.active.state,
      cache: keys, cached: c.map(r => new URL(r.url).pathname.replace('/tomoshibi/', '/')), start: man.start_url, display: man.display };
  })()`);

  await send('Page.reload', {}, P); await sleep(4000);
  out.online = await ev(`(async () => {
    document.querySelector('#btnJourney').click(); await new Promise(r => setTimeout(r, 2500));
    const T = window.__tomo;
    return { controlled: !!navigator.serviceWorker.controller, board: T && T.G ? T.G.puz.w + 'x' + T.G.puz.h : null, title: document.querySelector('#gTitle').textContent };
  })()`);

  // 通信を切る（ページとサービスワーカーの両方）
  const off = { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 };
  const swT = (await targets()).filter(t => t.type === 'service_worker');
  out.swTargets = swT.length;
  for (const t of swT) { const S = await attach(t); await send('Network.enable', {}, S); await send('Network.emulateNetworkConditions', off, S); }
  await send('Network.emulateNetworkConditions', off, P);
  await send('Page.reload', {}, P); await sleep(6000);
  out.offline = await ev(`(async () => {
    const net = await fetch('https://m-hatakeyama-13.github.io/tomoshibi/README.md?x=' + Date.now(), { cache: 'no-store' }).then(r => 'つながった ' + r.status, e => '切れている');
    const home = !!document.querySelector('#btnDaily');
    if (home) document.querySelector('#btnDaily').click();
    await new Promise(r => setTimeout(r, 4000));
    const T = window.__tomo;
    return { network: net, home, onLine: navigator.onLine, board: T && T.G ? T.G.puz.w + 'x' + T.G.puz.h : null, title: document.querySelector('#gTitle') && document.querySelector('#gTitle').textContent };
  })()`);
  out.errors = logs;
  console.log(JSON.stringify(out, null, 1));
  await send('Browser.close');
  await sleep(500);
})().catch(e => { console.log('失敗: ' + e.message); }).finally(() => { try { child.kill(); } catch (e) {} setTimeout(() => process.exit(0), 300); });
