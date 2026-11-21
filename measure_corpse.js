// Measure the world-space bounding box of a fallen NPC.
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
    if (r.exceptionDetails) return { __err: JSON.stringify(r.exceptionDetails).slice(0, 600) };
    return r.result.value;
  };
  await send('Runtime.enable');
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await expr(`(() => { const g = window.__game; g.state.running = true;
    const n = g.npcs[2]; window.__v = n;
    const V3 = g.scene.position.constructor;
    n.hurt(new V3(n.root.position.x, 1.2, n.root.position.z), new V3(1,0,0), 200); })()`);
  await new Promise(r => setTimeout(r, 2500));
  const out = await expr(`(async () => {
    const THREE = await import('three');
    const g = window.__game, n = window.__v;
    n.root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(n.mesh);
    const r3 = v => [+v.x.toFixed(2), +v.y.toFixed(2), +v.z.toFixed(2)];
    return { rootY: +n.root.position.y.toFixed(3), tilt: +n.root.rotation.x.toFixed(3),
      box: { min: r3(box.min), max: r3(box.max) }, height: +(box.max.y - box.min.y).toFixed(3) };
  })()`);
  console.log(JSON.stringify(out, null, 1));
  ws.close(); process.exit(0);
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });