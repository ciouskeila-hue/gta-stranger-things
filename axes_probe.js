// Measure which world direction each scanned arm bone's LOCAL X/Z axis maps to
// at rest. poseRig() and applyGesture() both author deltas as local euler XYZ,
// which is only correct if those axes line up with the character's forward/right.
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
  await sleep(2000);

  const out = await expr(`(async()=>{
    const THREE = window.__game.THREE;
    const g = window.__game;
    if (!THREE) return { err: 'no __THREE' };
    const probe = (bones, tag) => {
      const out = {};
      for (const k of ['armR','armL','forearmR','thighR','chest','head']) {
        const b = bones[k]; if (!b) { out[k] = 'missing'; continue; }
        b.updateWorldMatrix(true, false);
        const q = new THREE.Quaternion(); b.getWorldQuaternion(q);
        const ax = new THREE.Vector3(1,0,0).applyQuaternion(q);
        const ay = new THREE.Vector3(0,1,0).applyQuaternion(q);
        const az = new THREE.Vector3(0,0,1).applyQuaternion(q);
        // world direction of the bone's own +Y axis = along the limb
        out[k] = { x: ax.toArray().map(v=>+v.toFixed(2)), y: ay.toArray().map(v=>+v.toFixed(2)), z: az.toArray().map(v=>+v.toFixed(2)) };
      }
      return out;
    };
    g.markMission('m10');
    const m = g.story.marker;
    g.teleport(m.x, m.z, 0);
    await new Promise(r=>setTimeout(r,1200));
    const l = g.cineStandIn;
    return {
      player: g.actor ? probe(g.actor.bones, 'player') : null,
      listener: l ? probe(l.userData.bones, 'listener') : null,
    };
  })()`);
  console.log(JSON.stringify(out, null, 1));
  ws.close(); process.exit(0);
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });
