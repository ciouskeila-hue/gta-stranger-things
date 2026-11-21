// Teleport the player to an empty spot, park every NPC far away, and
// screenshot the player from the front.
//   node shot_player2.js <out.png> [port] [dist]
const fs = require('fs');
const OUT = process.argv[2] || 'dl/player_solo.png';
const PORT = +(process.argv[3] || 9222);
const DIST = +(process.argv[4] || 2.6);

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
    g.player.hp = g.player.maxHp;
    g.state.freecam = true;
    // move the player and every NPC out of each other's way
    const px = -264, pz = -140;
    g.state.pos.set(px, 0, pz);
    g.actor.root.position.set(px, 0, pz);
    g.actor.root.rotation.y = 0;
    g.npcs.forEach((n, i) => {
      n.root.position.set(px + 40 + i * 4, 0, pz + 40);
      n.home.set(px + 40 + i * 4, 0, pz + 40);
      n.wander.set(px + 40 + i * 4, 0, pz + 40);
    });
    const V3 = g.scene.position.constructor;
    const d = ${DIST};
    g.camera.position.set(px, 1.05, pz + d);
    g.camera.lookAt(new V3(px, 0.85, pz));
    return { pos: [px, pz], cam: g.camera.position.toArray().map(v => +v.toFixed(2)) };
  })()`);
  console.log(JSON.stringify(info));
  await new Promise(r => setTimeout(r, 900));
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(OUT, Buffer.from(shot.data, 'base64'));
  console.log('wrote', OUT);
  ws.close(); process.exit(0);
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });