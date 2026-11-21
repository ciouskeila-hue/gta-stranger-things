// Kill a scanned NPC outright and confirm die() + the 3 s fade run clean.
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
  const expr = async code => {
    const r = await send('Runtime.evaluate', { expression: code, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) return { __err: JSON.stringify(r.exceptionDetails).slice(0, 900) };
    return r.result.value;
  };
  await send('Runtime.enable');
  const out = await expr(`(async () => {
    const g = window.__game;
    const errs = [];
    window.addEventListener('error', e => errs.push(String(e.message)));
    const n = g.npcs[1];
    const V3 = g.scene.position.constructor;
    n.hurt(new V3(n.root.position.x, 1.2, n.root.position.z), new V3(0, 0, -1), 200);
    const marks = [];
    for (const wait of [1000, 2500, 2000]) {
      await new Promise(r => setTimeout(r, wait));
      let opacity = null;
      n.mesh.traverse(o => { if (o.material && opacity === null) opacity = o.material.opacity; });
      marks.push({ dead: n.dead, deadT: +n.deadT.toFixed(2), vis: n.root.visible, opacity, y: +n.root.position.y.toFixed(2) });
    }
    return { marks, errs, log: (document.getElementById('log') || {}).innerText?.slice(-160) || '' };
  })()`);
  console.log(JSON.stringify(out, null, 1));
  ws.close(); process.exit(0);
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });