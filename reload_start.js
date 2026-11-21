// Reload the game tab, press 点击开始, wait, then report + screenshot.
//   node reload_start.js [port] [runMs] [out.png]
const fs = require('fs');
const PORT = +(process.argv[2] || 9222);
const RUN = +(process.argv[3] || 5000);
const OUT = process.argv[4] || 'dl/game_mike3.png';

(async () => {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find(t => t.type === 'page' && /127\.0\.0\.1:8080/.test(t.url));
  if (!page) throw new Error('no game page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const my = ++id;
    const on = ev => {
      const m = JSON.parse(ev.data);
      if (m.id !== my) return;
      ws.removeEventListener('message', on);
      m.error ? reject(new Error(JSON.stringify(m.error))) : resolve(m.result);
    };
    ws.addEventListener('message', on);
    ws.send(JSON.stringify({ id: my, method, params }));
  });
  const expr = async code => {
    const r = await send('Runtime.evaluate', { expression: code, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) return { __err: JSON.stringify(r.exceptionDetails).slice(0, 600) };
    return r.result.value;
  };
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Page.reload', { ignoreCache: true });
  await new Promise(r => setTimeout(r, 9000));
  const clicked = await expr(`(() => {
    const b = [...document.querySelectorAll('button, a, div')]
      .find(el => (el.innerText || '').trim() === '点击开始');
    if (!b) return { ok: false };
    b.click();
    return { ok: true };
  })()`);
  await new Promise(r => setTimeout(r, RUN));
  const state = await expr(`(() => {
    const g = window.__game;
    const a = g && g.actor;
    const r3 = v => v ? [+v.x.toFixed(2), +v.y.toFixed(2), +v.z.toFixed(2)] : null;
    return {
      start: null,
      running: g ? g.state.running : 'no __game',
      actorMesh: a ? (a.mesh ? a.mesh.type : 'undefined') : 'no actor',
      actorMeshVisible: a && a.mesh ? a.mesh.visible : null,
      bonesCount: a && a.bones ? Object.keys(a.bones).length : null,
      rootChildren: a && a.root ? a.root.children.map(c => c.type) : null,
      log: (document.getElementById('log') || {}).innerText?.slice(-400) || '',
    };
  })()`);
  if (state && state.start === null) state.start = clicked;
  console.log(JSON.stringify(state, null, 1));
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(OUT, Buffer.from(shot.data, 'base64'));
  console.log('wrote', OUT);
  ws.close(); process.exit(0);
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });