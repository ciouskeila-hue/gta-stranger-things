// Move the free camera in front of the player and screenshot a portrait.
//   node shot_player.js <out.png> [port] [dist]
const fs = require('fs');
const OUT = process.argv[2] || 'dl/player_front.png';
const PORT = +(process.argv[3] || 9222);
const DIST = +(process.argv[4] || 2.4);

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
    if (r.exceptionDetails) return { __err: JSON.stringify(r.exceptionDetails).slice(0, 500) };
    return r.result.value;
  };
  await send('Runtime.enable');
  const info = await expr(`(() => {
    const g = window.__game;
    if (!g || !g.actor) return 'no actor';
    g.state.freecam = true;
    g.player.hp = g.player.maxHp;
    const V3 = g.scene.position.constructor;
    const root = g.actor.root;
    const yaw = root.rotation.y;            // model faces +Z, rotated by yaw
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    // camera in front of the figure, at chest height, looking back at it
    const d = ${DIST};
    g.camera.position.set(root.position.x + fx * d, 1.15, root.position.z + fz * d);
    g.camera.lookAt(new V3(root.position.x, 0.95, root.position.z));
    return { yaw, pos: [+root.position.x.toFixed(2), +root.position.z.toFixed(2)], cam: g.camera.position.toArray().map(v => +v.toFixed(2)) };
  })()`);
  console.log(JSON.stringify(info));
  await new Promise(r => setTimeout(r, 700));
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(OUT, Buffer.from(shot.data, 'base64'));
  console.log('wrote', OUT);
  ws.close(); process.exit(0);
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });