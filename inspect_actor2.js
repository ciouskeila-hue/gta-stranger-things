const PORT = +(process.argv[2] || 9222);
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
  await send('Runtime.enable');
  const r = await send('Runtime.evaluate', {
    expression: `(() => {
      const g = window.__game;
      if (!g) return 'no __game';
      const a = g.actor;
      if (!a) return 'no actor';
      const out = { actorKeys: Object.keys(a), running: g.state.running };
      out.rootType = a.root && a.root.type;
      out.rootChildren = a.root ? a.root.children.map(c => c.type + '/' + (c.name || '-') + '/vis=' + c.visible) : null;
      out.meshType = a.mesh ? a.mesh.type : 'undefined';
      out.bonesKeys = a.bones ? Object.keys(a.bones) : null;
      out.sceneChildren = g.scene.children.length;
      return out;
    })()`, returnByValue: true,
  });
  console.log(JSON.stringify(r.result.value, null, 1));
  ws.close(); process.exit(0);
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });