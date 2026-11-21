// Kill an NPC, then poll deadT across separate evaluates (each one yields to
// the page's event loop, so requestAnimationFrame actually runs between polls).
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
  await expr(`window.__errs = [];
    addEventListener('error', e => window.__errs.push(String(e.message)));
    (() => { const g = window.__game; const n = g.npcs[3];
      const V3 = g.scene.position.constructor;
      n.hurt(new V3(n.root.position.x, 1.2, n.root.position.z), new V3(0,0,-1), 200);
      window.__victim = n; })();`);
  const snap = () => expr(`(() => { const n = window.__victim;
    let op = null; n.mesh.traverse(o => { if (o.material && op === null) op = o.material.opacity; });
    return { deadT: +n.deadT.toFixed(2), vis: n.root.visible,
      rootY: +n.root.position.y.toFixed(2), tilt: +n.root.rotation.x.toFixed(2), opacity: op };
  })()`);
  const marks = [];
  for (let i = 0; i < 6; i++) {
    await new Promise(r => setTimeout(r, 900));
    marks.push(await snap());
  }
  const errs = await expr('window.__errs');
  console.log(JSON.stringify({ marks, errs }, null, 1));
  ws.close(); process.exit(0);
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });