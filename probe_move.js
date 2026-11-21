// Isolate the character controller from updatePlayer: call moveCharacter
// directly with a known delta and watch the kinematic body walk.
const PORT = +(process.argv[2] || 9222);
(async () => {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find(t => t.type === 'page' && /127\.0\.0\.1:8080/.test(t.url));
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const send = (m, p = {}) => new Promise((resolve, reject) => {
    const my = ++id;
    const on = ev => {
      const o = JSON.parse(ev.data);
      if (o.id !== my) return;
      ws.removeEventListener('message', on);
      o.error ? reject(new Error(JSON.stringify(o.error))) : resolve(o.result);
    };
    ws.addEventListener('message', on);
    ws.send(JSON.stringify({ id: my, method: m, params: p }));
  });
  const expr = async code => {
    const r = await send('Runtime.evaluate', { expression: code, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) return { __err: JSON.stringify(r.exceptionDetails).slice(0, 900) };
    return r.result.value;
  };
  await send('Runtime.enable');
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });

  const out = await expr(`(async () => {
    const g = window.__game;
    const ph = await import('./physics.js');
    const w = ph.worldRef();
    // Stop the game loop's own writes so the only mover is this probe.
    g.state.running = false;
    ph.setPlayerPosition(298, 0, -154);
    const rows = [];
    for (let i = 0; i < 8; i++) {
      const r = ph.moveCharacter(g.state.pos, { x: 0.1, y: -0.02, z: 0 }, 1/60, true);
      rows.push({ i, res: r && { x: +r.x.toFixed(3), y: +r.y.toFixed(3), z: +r.z.toFixed(3), feet: +r.feetY.toFixed(3), gnd: r.grounded } });
    }
    // and what the world thinks the capsule is at
    const colliders = w.colliders.len();
    return { rows, colliders, version: ph.RAPIER.version() };
  })()`);
  console.log(JSON.stringify(out, null, 1));
  ws.close(); process.exit(0);
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });
