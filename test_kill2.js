// Prove whether the rAF loop is alive after a kill, and what throws.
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
    const origErr = console.error;
    console.error = (...a) => { errs.push(a.map(String).join(' ').slice(0, 300)); origErr(...a); };
    window.addEventListener('error', e => errs.push('win: ' + String(e.message)));
    window.addEventListener('unhandledrejection', e => errs.push('rej: ' + String(e.reason)));
    const n = g.npcs[2];
    const V3 = g.scene.position.constructor;
    // fps counter: rAF alive?
    let frames = 0;
    const tick = () => { frames++; requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
    const t0 = performance.now();
    n.hurt(new V3(n.root.position.x, 1.2, n.root.position.z), new V3(0, 0, -1), 200);
    await new Promise(r => setTimeout(r, 2500));
    const dtSec = (performance.now() - t0) / 1000;
    const opacity = { v: null };
    n.mesh.traverse(o => { if (o.material && opacity.v === null) opacity.v = o.material.opacity; });
    return {
      frames, fps: +(frames / dtSec).toFixed(1), dtSec: +dtSec.toFixed(2),
      dead: n.dead, deadT: +n.deadT.toFixed(3), rootY: +n.root.position.y.toFixed(3),
      tilt: +n.root.rotation.x.toFixed(3), opacity: opacity.v,
      errs,
    };
  })()`);
  console.log(JSON.stringify(out, null, 1));
  ws.close(); process.exit(0);
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });