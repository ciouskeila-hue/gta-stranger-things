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
      if (!g) return 'no game';
      const r3 = v => v ? [+v.x.toFixed(2), +v.y.toFixed(2), +v.z.toFixed(2)] : null;
      // THREE lives in the module scope; reach the constructor via an existing object
      const V3 = g.scene.position.constructor;
      const Box3 = g.scene.children[0].geometry ? null : null;
      return g.npcs.map((n, i) => {
        const o = { i, pos: r3(n.root.position), hp: Math.round(n.hp), dead: !!n.dead,
          meshType: n.mesh ? n.mesh.type : null,
          bones: n.bones ? Object.keys(n.bones).length : 0 };
        // world Y extent from the mesh's own vertices is too costly; use the
        // skinned root's matrixWorld translation + bone hip height instead
        if (n.mesh) {
          const m = n.mesh;
          m.updateMatrixWorld(true);
          const p = new V3(0, 0, 0);
          m.getWorldPosition(p);
          o.meshWorld = r3(p);
          o.meshScale = r3(m.scale);
          if (m.isSkinnedMesh && m.skeleton) {
            const wp = new V3();
            const names = ['hips', 'head', 'footL', 'footR'];
            o.boneWorld = {};
            for (const b of m.skeleton.bones) {
              if (names.includes(b.name)) { b.getWorldPosition(wp); o.boneWorld[b.name] = r3(wp); }
            }
          }
        }
        return o;
      });
    })()`, returnByValue: true,
  });
  console.log(JSON.stringify(r.result.value ?? r, null, 1));
  ws.close(); process.exit(0);
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });