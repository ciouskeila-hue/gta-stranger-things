// Listen on the CDP Runtime/Log domains for the exception that kills the loop.
const PORT = +(process.argv[2] || 9222);
(async () => {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find(t => t.type === 'page' && /127\.0\.0\.1:8080/.test(t.url));
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const seen = [];
  ws.addEventListener('message', ev => {
    const m = JSON.parse(ev.data);
    if (m.method === 'Runtime.exceptionThrown') {
      const d = m.params.exceptionDetails;
      seen.push((d.exception && (d.exception.description || d.exception.value)) || d.text);
    }
    if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') {
      seen.push('LOG ' + m.params.entry.text);
    }
  });
  const send = (method, params = {}) => new Promise(resolve => {
    const my = ++id;
    const on = ev => {
      const m = JSON.parse(ev.data);
      if (m.id !== my) return;
      ws.removeEventListener('message', on);
      resolve(m.result);
    };
    ws.addEventListener('message', on);
    ws.send(JSON.stringify({ id: my, method, params }));
  });
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Runtime.evaluate', { expression:
    `(() => { const g = window.__game; const n = g.npcs[4]; const V3 = g.scene.position.constructor;
      g.state.running = true;
      n.hurt(new V3(n.root.position.x, 1.2, n.root.position.z), new V3(0,0,-1), 200); })()` });
  await new Promise(r => setTimeout(r, 4000));
  console.log(JSON.stringify(seen.slice(0, 6), null, 1));
  ws.close(); process.exit(0);
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });