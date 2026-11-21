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
  await send('Runtime.enable');
  const r = await send('Runtime.evaluate', {
    expression: `(() => {
      const g = window.__game;
      const p = g && g.player;
      return {
        hp: p ? p.hp : null, maxHp: p ? p.maxHp : null,
        log: (document.getElementById('log') || {}).innerText?.slice(-500) || '',
        // actor mesh: is it the scanned Group (model) or the procedural SkinnedMesh?
        actorMesh: g && g.actor && g.actor.mesh ? g.actor.mesh.type : null,
        actorBones: g && g.actor && g.actor.bones ? Object.keys(g.actor.bones).length : null,
        actorChildren: g && g.actor && g.actor.mesh ? g.actor.mesh.children.map(c => c.type + ':' + (c.name || '-')) : null,
      };
    })()`, returnByValue: true,
  });
  console.log(JSON.stringify(r.result.value ?? r, null, 1));
  ws.close(); process.exit(0);
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });