// Hold W for a few seconds and screenshot the player mid-stride from the side.
const fs = require('fs');
const PORT = +(process.argv[2] || 9222);
const OUT = process.argv[3] || 'dl/walk.png';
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
  await expr(`(() => {
    const g = window.__game;
    g.state.running = true;
    g.player.hp = g.player.maxHp;
    // clear space and move every NPC away
    const px = -264, pz = -150;
    g.state.pos.set(px, 0, pz);
    g.npcs.forEach((n, i) => n.root.position.set(px + 60 + i * 4, 0, pz + 60));
    // walk north for a while
    window.__keys = ['KeyW'];
    dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW' }));
  })()`);
  await new Promise(r => setTimeout(r, 1400));
  const info = await expr(`(() => {
    const g = window.__game;
    const V3 = g.scene.position.constructor;
    const p = g.actor.root.position, yaw = g.actor.root.rotation.y;
    g.state.freecam = true;
    // to the figure's left side
    g.camera.position.set(p.x + Math.cos(yaw) * 2.8, 1.0, p.z - Math.sin(yaw) * 2.8);
    g.camera.lookAt(new V3(p.x, 0.9, p.z));
    return { pos: [+p.x.toFixed(1), +p.z.toFixed(1)], speed: +g.actor.speed.toFixed(2), yaw: +yaw.toFixed(2) };
  })()`);
  console.log(JSON.stringify(info));
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(OUT, Buffer.from(shot.data, 'base64'));
  console.log('wrote', OUT);
  ws.close(); process.exit(0);
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });