// Measure the world-space height of the player, the listener and a crowd NPC.
// If the player is a head shorter than everyone else, that is a model scale bug
// and it also makes every gesture read as too small.
const PORT = 9338;
const URL = 'http://127.0.0.1:8080/index.html';

(async () => {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find(t => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const pending = new Map();
  ws.addEventListener('message', ev => {
    const o = JSON.parse(ev.data);
    if (o.id && pending.has(o.id)) { const p = pending.get(o.id); pending.delete(o.id); o.error ? p.rej(new Error(JSON.stringify(o.error))) : p.res(o.result); }
  });
  const send = (m, p = {}) => new Promise((res, rej) => { const my = ++id; pending.set(my, { res, rej }); ws.send(JSON.stringify({ id: my, method: m, params: p })); });
  const expr = async c => {
    const r = await send('Runtime.evaluate', { expression: c, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) return { __err: (r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text };
    return r.result.value;
  };
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await send('Page.bringToFront');
  await send('Page.navigate', { url: URL });
  for (let i = 0; i < 70; i++) {
    await sleep(500);
    const n = await expr(`(()=>{const g=window.__game;if(!g||!g.scene)return -1;let n=0;g.scene.traverse(o=>{if(o.isInstancedMesh)n++});return n;})()`);
    if (n > 0) break;
  }
  await sleep(2200);

  const out = await expr(`(async()=>{
    const g = window.__game, THREE = g.THREE;
    const box = (obj) => { obj.updateWorldMatrix(true,true); const b = new THREE.Box3().setFromObject(obj); return { y0:+b.min.y.toFixed(2), y1:+b.max.y.toFixed(2), h:+(b.max.y-b.min.y).toFixed(2) }; };
    const res = { player: box(g.actor.root), npc0: g.npcs[0] ? box(g.npcs[0].root) : null };
    // bone chain length in world units
    const dist = (a, b) => { const va=new THREE.Vector3(), vb=new THREE.Vector3(); a.updateWorldMatrix(true,false); b.updateWorldMatrix(true,false); a.getWorldPosition(va); b.getWorldPosition(vb); return +va.distanceTo(vb).toFixed(3); };
    const bn = g.actor.bones;
    res.playerBones = {
      hipsHead: bn.hips && bn.head ? dist(bn.hips, bn.head) : null,
      armR_forearm: bn.armR && bn.forearmR ? dist(bn.armR, bn.forearmR) : null,
      thigh_shin: bn.thighR && bn.shinR ? dist(bn.thighR, bn.shinR) : null,
    };
    if (g.npcs[0]) {
      const n = g.npcs[0].bones;
      res.npcBones = {
        hipsHead: n.hips && n.head ? dist(n.hips, n.head) : null,
        armR_forearm: n.armR && n.forearmR ? dist(n.armR, n.forearmR) : null,
        thigh_shin: n.thighR && n.shinR ? dist(n.thighR, n.shinR) : null,
      };
    }
    res.playerRootScale = g.actor.root.scale.toArray();
    res.playerMeshScale = g.actor.mesh.scale.toArray();
    return res;
  })()`);
  console.log(JSON.stringify(out, null, 1));
  ws.close(); process.exit(0);
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });