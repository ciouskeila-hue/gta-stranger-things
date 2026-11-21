// Two things at once: is the tab actually animating, and does the ground
// collider stop the capsule when the delta points into it?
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
    const r = await send('Runtime.evaluate', { expression: code, returnByValue: true });
    if (r.exceptionDetails) return { __err: JSON.stringify(r.exceptionDetails).slice(0, 900) };
    return r.result.value;
  };
  await send('Runtime.enable');
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });

  await expr(`window.__frames = 0; (function c(){ window.__frames++; requestAnimationFrame(c); })(); 'started'`);
  const t0 = await expr(`({ frames: window.__frames, hidden: document.hidden, vis: document.visibilityState })`);
  await new Promise(r => setTimeout(r, 2000));
  const t1 = await expr(`({ frames: window.__frames, hidden: document.hidden, vis: document.visibilityState })`);
  console.log('rAF over 2s:', JSON.stringify(t0), '->', JSON.stringify(t1));

  const ground = await expr(`(async () => {
    const ph = await import('./physics.js');
    const g = window.__game;
    g.state.running = false;
    ph.setPlayerPosition(298, 1.5, -154);
    const rows = [];
    for (let i = 0; i < 10; i++) {
      const r = ph.moveCharacter(g.state.pos, { x: 0, y: -0.5, z: 0 }, 1/60, false);
      rows.push([+r.feetY.toFixed(3), r.grounded]);
    }
    // then a horizontal walk on flat ground
    ph.setPlayerPosition(298, 0, -154);
    const xs = [];
    for (let i = 0; i < 10; i++) {
      const r = ph.moveCharacter(g.state.pos, { x: 0, y: -0.02, z: -0.087 }, 1/60, true);
      xs.push([+r.z.toFixed(3), +r.feetY.toFixed(3), r.grounded]);
    }
    return { fall: rows, walk: xs };
  })()`);
  console.log('ground/walk:', JSON.stringify(ground, null, 1));
  ws.close(); process.exit(0);
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });
