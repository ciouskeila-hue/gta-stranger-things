// Run the corpse well past 3 s and log the fade.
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
    if (r.exceptionDetails) return { __err: JSON.stringify(r.exceptionDetails).slice(0, 900) };
    return r.result.value;
  };
  await send('Runtime.enable');
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await expr(`(() => { const g = window.__game; g.state.running = true;
    const n = g.npcs[5]; window.__v = n;
    const V3 = g.scene.position.constructor;
    n.hurt(new V3(n.root.position.x, 1.2, n.root.position.z), new V3(0,0,-1), 200); })()`);
  const marks = [];
  for (let i = 0; i < 9; i++) {
    await new Promise(r => setTimeout(r, 1000));
    marks.push(await expr(`(() => { const n = window.__v;
      let op = null, cnt = 0; n.mesh.traverse(o => { if (o.material) { cnt++; if (op === null) op = o.material.opacity; } });
      return { deadT: +n.deadT.toFixed(2), rootY: +n.root.position.y.toFixed(2),
        velY: +n.vel.y.toFixed(2), mats: cnt, opacity: op === null ? null : +op.toFixed(2) };
    })()`));
  }
  console.log(JSON.stringify(marks, null, 1));
  ws.close(); process.exit(0);
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });