// Press the game's start button, then let it run a moment.
//   node start_game.js [port] [runMs]
const PORT = +(process.argv[2] || 9222);
const RUN = +(process.argv[3] || 4000);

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
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 400));
    return r.result.value;
  };
  await send('Runtime.enable');
  const clicked = await expr(`(() => {
    const b = [...document.querySelectorAll('button, a, div')]
      .find(el => (el.innerText || '').trim() === '点击开始');
    if (!b) return { ok: false, seen: [...document.querySelectorAll('button')].map(x => x.innerText.trim()) };
    b.click();
    return { ok: true };
  })()`);
  console.log('start', JSON.stringify(clicked));
  await new Promise(r => setTimeout(r, RUN));
  // report any runtime error and the first-person camera pose
  const state = await expr(`(() => ({
    err: (window.__lastErr || ''),
    log: (document.getElementById('log') || {}).innerText?.slice(-300) || '',
  }))()`);
  console.log(JSON.stringify(state, null, 1));
  ws.close(); process.exit(0);
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });