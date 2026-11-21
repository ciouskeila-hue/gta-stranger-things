// Drive the player straight into a building wall and check where he stops.
// With Rapier the capsule should halt at its own radius from the AABB face,
// and his centre must never be inside the box. The old grid collision used
// PAD = 0.42 so the numbers differ by ~8 cm — enough to tell the paths apart.
const fs = require('fs');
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
    if (r.exceptionDetails) return { __err: JSON.stringify(r.exceptionDetails).slice(0, 700) };
    return r.result.value;
  };
  await send('Runtime.enable');
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });

  // Pick a building, put the player 6 m south of it, facing north (-Z).
  const setup = await expr(`(() => {
    const g = window.__game;
    g.state.running = true;
    g.state.freecam = false;
    g.player.hp = g.player.maxHp;
    const b = g.buildings.find(b => (b.maxX - b.minX) > 8 && (b.maxZ - b.minZ) > 8);
    const cx = (b.minX + b.maxX) / 2;
    const z = b.maxZ + 6;
    g.state.yaw = 0;                 // yaw 0 faces +Z? check forward vector
    g.teleport(cx, z, 0);
    g.npcs.forEach((n, i) => n.root.position.set(cx + 40 + i * 4, 0, z - 40));
    return { b, start: { x: cx, z } };
  })()`);
  console.log('setup', JSON.stringify(setup));
  if (setup.__err) { console.log(setup.__err); process.exit(1); }

  // forward = (-sin yaw, -cos yaw). yaw = PI gives +Z; we start at maxZ + 6
  // so we need to walk north, i.e. -Z, which is yaw = 0.
  await expr(`window.__game.state.yaw = 0`);
  await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', code: 'KeyW', key: 'w', windowsVirtualKeyCode: 87 });
  await new Promise(r => setTimeout(r, 2200));
  const mid = await expr(`(() => {
    const g = window.__game;
    return { x: +g.state.pos.x.toFixed(3), z: +g.state.pos.z.toFixed(3), y: +g.state.pos.y.toFixed(3), gnd: g.state.onGround };
  })()`);
  await new Promise(r => setTimeout(r, 2200));
  const end = await expr(`(() => {
    const g = window.__game;
    return { x: +g.state.pos.x.toFixed(3), z: +g.state.pos.z.toFixed(3), y: +g.state.pos.y.toFixed(3), gnd: g.state.onGround };
  })()`);
  await send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'KeyW', key: 'w', windowsVirtualKeyCode: 87 });

  const b = setup.b;
  const gap = +(end.z - b.maxZ).toFixed(3);
  const inside = end.x > b.minX && end.x < b.maxX && end.z > b.minZ && end.z < b.maxZ;
  console.log(JSON.stringify({
    building: { minX: +b.minX.toFixed(2), maxX: +b.maxX.toFixed(2), minZ: +b.minZ.toFixed(2), maxZ: +b.maxZ.toFixed(2), h: +b.h.toFixed(2) },
    mid, end, gapToWall: gap, inside,
  }));
  ws.close(); process.exit(0);
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });
