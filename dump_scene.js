// Walk the live three.js scene from the WebGL context's rendered objects.
// game.js is an ES module with no global handle, so find the scene through the
// renderer installed on the canvas by walking the animation frame closure is
// not possible — instead the page exposes __scene for debugging only.
const PORT = +(process.argv[2] || 9222);

(async () => {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find(t => t.type === 'page' && /127\.0\.0\.1:8080/.test(t.url));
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
  await send('Runtime.enable');
  const r = await send('Runtime.evaluate', {
    expression: `(() => {
      const keys = Object.keys(window).filter(k => /scene|actor|three|__/i.test(k));
      return { keys, dbg: typeof window.__dbg };
    })()`, returnByValue: true,
  });
  console.log(JSON.stringify(r.result.value, null, 1));
  ws.close(); process.exit(0);
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });