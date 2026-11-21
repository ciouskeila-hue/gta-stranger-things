// Kill a pedestrian and photograph the corpse from the side.
const fs = require('fs');
const PORT = +(process.argv[2] || 9222);
const OUT = process.argv[3] || 'dl/corpse.png';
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
  const info = await expr(`(() => {
    const g = window.__game;
    g.state.running = true;
    g.state.freecam = true;
    const n = g.npcs[1];
    const V3 = g.scene.position.constructor;
    // clear the others out of frame
    g.npcs.forEach((m, i) => { if (i) { m.root.position.set(n.root.position.x + 30 + i * 3, 0, n.root.position.z); } });
    n.hurt(new V3(n.root.position.x, 1.2, n.root.position.z), new V3(1, 0, 0), 200);
    // camera to the side, 3 m away, at 1.2 m
    g.camera.position.set(n.root.position.x + 2.6, 1.1, n.root.position.z - 2.2);
    g.camera.lookAt(new V3(n.root.position.x, 0.45, n.root.position.z));
    return { npc: [n.root.position.x, n.root.position.z] };
  })()`);
  console.log(JSON.stringify(info));
  await new Promise(r => setTimeout(r, 2200));
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(OUT, Buffer.from(shot.data, 'base64'));
  console.log('wrote', OUT);
  ws.close(); process.exit(0);
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });