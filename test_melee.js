// Drive a melee strike next to an NPC and report whether the frame loop threw.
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
  // install an error trap, stand the player on NPC 0, swing five times
  const out = await expr(`(async () => {
    const g = window.__game;
    const errs = [];
    window.addEventListener('error', e => errs.push(String(e.message)));
    const n = g.npcs[0];
    const before = { hp: n.hp, hostile: n.hostile };
    // stand in melee range facing it
    g.state.pos.set(n.root.position.x, 0, n.root.position.z + 1.2);
    g.actor.root.position.set(n.root.position.x, 0, n.root.position.z + 1.2);
    g.faceNPC(0);
    const hpAfter = [];
    for (let i = 0; i < 5; i++) {
      hpAfter.push(g.melee());
      await new Promise(r => setTimeout(r, 420));
    }
    await new Promise(r => setTimeout(r, 800));
    return {
      before,
      hpAfter,
      hostileAfter: n.hostile,
      dead: n.dead,
      errs,
      log: (document.getElementById('log') || {}).innerText?.slice(-260) || '',
    };
  })()`);
  console.log(JSON.stringify(out, null, 1));
  ws.close(); process.exit(0);
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });