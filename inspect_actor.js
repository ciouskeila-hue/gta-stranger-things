// Report the player actor's transform / geometry / skeleton state in the live game.
//   node inspect_actor.js [port]
const PORT = +(process.argv[2] || 9222);

(async () => {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find(t => t.type === 'page' && /127\.0\.0\.1:8080/.test(t.url));
  if (!page) throw new Error('no game page');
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
  const expr = async code => {
    const r = await send('Runtime.evaluate', { expression: code, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) return { __err: JSON.stringify(r.exceptionDetails).slice(0, 600) };
    return r.result.value;
  };
  const out = await expr(`(() => {
    const g = window.__game;
    if (!g) return 'no __game';
    const a = g.actor;
    if (!a) return { err: 'no actor' };
    const r3 = v => v ? [+v.x.toFixed(3), +v.y.toFixed(3), +v.z.toFixed(3)] : null;
    const m = a.mesh;
    const info = {
      running: g.state.running,
      rootPos: r3(a.root.position),
      meshType: m.type,
      meshVisible: m.visible,
      meshPos: r3(m.position),
      meshScale: r3(m.scale),
      meshQuat: m.quaternion ? [+m.quaternion.x.toFixed(3), +m.quaternion.y.toFixed(3), +m.quaternion.z.toFixed(3), +m.quaternion.w.toFixed(3)] : null,
      children: m.children.map(c => c.type + ':' + (c.name || '-')),
      boneNames: Object.keys(a.bones),
      threeBoneCount: m.skeleton ? m.skeleton.bones.length : null,
      skinned: !!m.isSkinnedMesh,
      bindMode: m.bindMode,
      bindMatrix: m.bindMatrix ? Array.from(m.bindMatrix.elements).map(v => +v.toFixed(3)) : null,
    };
    // world-space bounding box of the whole actor root
    if (window.THREE) {
      const box = new THREE.Box3().setFromObject(a.root);
      info.worldBox = box.isEmpty() ? 'EMPTY' : {
        min: r3(box.min), max: r3(box.max),
        size: r3(box.getSize(new THREE.Vector3())),
      };
    }
    if (m.geometry) {
      if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
      info.geomSphere = m.geometry.boundingSphere ? {
        c: r3(m.geometry.boundingSphere.center), r: +m.geometry.boundingSphere.radius.toFixed(3),
      } : null;
      info.geomCount = m.geometry.attributes.position ? m.geometry.attributes.position.count : 0;
    }
    // Hips bone absolute pose (are the boots below the ground?)
    const hips = m.skeleton && m.skeleton.bones.find(b => b.name === 'hips');
    if (hips) {
      const wp = new THREE.Vector3(); hips.getWorldPosition(wp);
      info.hipsWorld = r3(wp);
      info.hipsPos = r3(hips.position);
    }
    info.drawRange = m.drawRange ? { start: m.drawRange.start, count: m.drawRange.count } : null;
    return info;
  })()`);
  console.log(JSON.stringify(out, null, 1));
  ws.close(); process.exit(0);
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });