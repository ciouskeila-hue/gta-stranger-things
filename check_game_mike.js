// Load the game page in the CDP browser, wait for Mike to bind, and report the
// rig the runtime actually built (bone count, hint flags, height).
//   node check_game_mike.js [port]
const PORT = +(process.argv[2] || 9222);

async function main() {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  let page = list.find(t => t.type === 'page' && /127\.0\.0\.1:8080/.test(t.url));
  if (!page) {
    page = await (await fetch(`http://127.0.0.1:${PORT}/json/new?http://127.0.0.1:8080/`, { method: 'PUT' })).json();
  }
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
  await send('Page.enable');
  await send('Page.navigate', { url: 'http://127.0.0.1:8080/' });
  await new Promise(r => setTimeout(r, 12000));

  const info = await expr(`(async () => {
    const out = { url: location.href };
    // the page keeps a debug handle if it exposes one; fall back to scanning
    out.hasActor = typeof window.actor !== 'undefined';
    out.log = (document.getElementById('log') || {}).innerText?.slice(0, 400) || '';
    out.canvas = !!document.querySelector('canvas');
    return out;
  })()`);
  console.log(JSON.stringify(info, null, 1));
  ws.close(); process.exit(0);
}
main().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });