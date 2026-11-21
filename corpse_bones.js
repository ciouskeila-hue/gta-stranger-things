// Where are the corpse's head and feet in world space?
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
    const r = await send('Runtime.evaluate', { expression: code, returnByValue: true });
    if (r.exceptionDetails) return { __err: JSON.stringify(r.exceptionDetails).slice(0, 600) };
    return r.result.value;
  };
  await send('Runtime.enable');
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await expr(`(() => { const g = window.__game; g.state.running = true;
    const n = g.npcs[2]; window.__v = n;
    const V3 = g.scene.position.constructor;
    n.hurt(new V3(n.root.position.x, 1.2, n.root.position.z), new V3(1,0,0), 200); })()`);
  await new Promise(r => setTimeout(r, 2600));
  const out = await expr(`(() => {
    const n = window.__v, g = window.__game;
    const V3 = g.scene.position.constructor;
    n.root.updateMatrixWorld(true);
    const p = new V3();
    const read = name => {
      const b = n.bones[name];
      if (!b) return null;
      b.getWorldPosition(p);
      return [+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)];
    };
    return {
      rootY: +n.root.position.y.toFixed(3),
      rot: [+n.root.rotation.x.toFixed(3), +n.root.rotation.y.toFixed(3), +n.root.rotation.z.toFixed(3)],
      order: n.root.rotation.order,
      head: read('head'), hips: read('hips'), footL: read('footL'), footR: read('footR'),
    };
  })()`);
  console.log(JSON.stringify(out, null, 1));
  ws.close(); process.exit(0);
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });