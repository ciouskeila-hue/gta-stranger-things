// Is the mouth on the FRONT of the head? Render the head from the actor's own
// forward and from behind; a mouth sphere placed with the wrong sign shows up
// as a dark oval on the back of the skull.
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
  await send('Emulation.setDeviceMetricsOverride', { width: 700, height: 700, deviceScaleFactor: 1, mobile: false });

  const info = await expr(`(async()=>{
    const g = window.__game, THREE = g.THREE;
    g.state.running = true;
    document.getElementById('start').classList.add('hidden');
    g.state.freecam = true;
    const head = g.actor.bones.head;
    head.updateWorldMatrix(true, false);
    const hv = new THREE.Vector3(); head.getWorldPosition(hv);
    const mouth = g.actor.face.mouth;
    const mv = new THREE.Vector3(); mouth.getWorldPosition(mv);
    // actor forward in world
    const yaw = g.actor.root.rotation.y;
    const fwd = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    const rel = mv.clone().sub(hv);
    return {
      headWorld: [+hv.x.toFixed(2), +hv.y.toFixed(2), +hv.z.toFixed(2)],
      mouthWorld: [+mv.x.toFixed(2), +mv.y.toFixed(2), +mv.z.toFixed(2)],
      relToHead: [+rel.x.toFixed(3), +rel.y.toFixed(3), +rel.z.toFixed(3)],
      dotForward: +rel.normalize().dot(fwd).toFixed(3),
      yaw: +yaw.toFixed(3),
      headBox: g.actor.face.box,
      rootPos: g.actor.root.position.toArray().map(v => +v.toFixed(2)),
    };
  })()`);
  console.log(JSON.stringify(info));

  // Front view of the face at 0.45 m, then back view
  const place = `(side)=>{
    const g = window.__game, THREE = g.THREE;
    const head = g.actor.bones.head; head.updateWorldMatrix(true,false);
    const hv = new THREE.Vector3(); head.getWorldPosition(hv);
    const yaw = g.actor.root.rotation.y;
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const rx = -Math.cos(yaw), rz = Math.sin(yaw);
    const s = side, dist = 0.42;
    const cx = hv.x + fx*dist*s, cz = hv.z + fz*dist*s;
    const yawCam = Math.atan2(-(hv.x-cx), -(hv.z-cz));
    g.look(cx, cz, yawCam, -0.02, hv.y+0.02);
  }`;
  await expr(`(${place})(1)`); await sleep(250); await shot('face_front.png');
  await expr(`(${place})(-1)`); await sleep(250); await shot('face_back.png');
  ws.close(); process.exit(0);
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });