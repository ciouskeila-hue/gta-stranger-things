// Does a pose delta actually move the mesh on this model? Poses each arm to a
// clearly visible angle and screenshots it, so a "gesture that does nothing"
// can be told apart from "gesture that the coat hides".
const PORT = 9338;
const URL = 'http://127.0.0.1:8080/index.html';
const fs = require('fs');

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
  const shot = async n => { const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(n, Buffer.from(r.data, 'base64')); console.log('wrote ' + n); };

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
  await send('Emulation.setDeviceMetricsOverride', { width: 900, height: 900, deviceScaleFactor: 1, mobile: false });

  const r = await expr(`(async()=>{
    const g = window.__game, THREE = g.THREE;
    g.state.running = true;
    document.getElementById('start').classList.add('hidden');
    g.state.freecam = true;
    // stop the walk pose from fighting us: hold the rig at rest
    const b = g.actor.bones;
    const p = g.actor.root.position, yaw = g.actor.root.rotation.y;
    const fx = Math.sin(yaw), fz = Math.cos(yaw), rx = -Math.cos(yaw), rz = Math.sin(yaw);
    const camX = p.x + fx*2.0 + rx*0.9, camZ = p.z + fz*2.0 + rz*0.9;
    const dx = p.x-camX, dz = p.z-camZ;
    g.look(camX, camZ, Math.atan2(-dx,-dz), -0.05, 1.5);
    // measure the right hand through each of several deltas
    const hand = () => { const v = new THREE.Vector3(); b.forearmR.updateWorldMatrix(true,false); b.forearmR.getWorldPosition(v); return v; };
    // Measure synchronously: awaiting a frame lets animateActor→poseRig rewrite
    // the arm and the reading describes the game loop, not the delta.
    const rest = hand().clone();
    const reach = [];
    for (const d of [[0,0,0],[-1.2,0,0],[-2.0,0,0],[0,0,1.2],[-1.2,0,0.9]]) {
      g.face.setBoneDelta(b.armR, d[0], d[1], d[2]);
      b.armR.updateMatrixWorld(true);
      b.forearmR.updateWorldMatrix(true, true);
      const v = hand();
      reach.push({ d, dx:+(v.x-rest.x).toFixed(3), dy:+(v.y-rest.y).toFixed(3), dz:+(v.z-rest.z).toFixed(3) });
    }
    g.face.setBoneDelta(b.armR, 0, 0, 0);
    const wh = (n) => { const v = new THREE.Vector3(); b[n].updateWorldMatrix(true,false); b[n].getWorldPosition(v); return [+v.x.toFixed(2), +v.y.toFixed(2), +v.z.toFixed(2)]; };
    return { reach, head: wh('head'), shoulderR: wh('armR'), rootPos: [+g.actor.root.position.x.toFixed(2), +g.actor.root.position.y.toFixed(2), +g.actor.root.position.z.toFixed(2)] };
  })()`);
  console.log(JSON.stringify(r, null, 1));
  await sleep(300);
  await shot('arm_raised.png');
  ws.close(); process.exit(0);
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });