// Sweep the mouth up and down the face and photograph each height, so the
// right line can be picked by eye instead of from box maths that keeps
// including the neck.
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
  const shot = async n => { const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(n, Buffer.from(r.data, 'base64')); };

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
  await send('Emulation.setDeviceMetricsOverride', { width: 560, height: 620, deviceScaleFactor: 1, mobile: false });

  await expr(`(async()=>{
    const g = window.__game, THREE = g.THREE;
    g.state.running = true;
    document.getElementById('start').classList.add('hidden');
    g.state.freecam = true;
    const head = g.actor.bones.head; head.updateWorldMatrix(true,false);
    const hv = new THREE.Vector3(); head.getWorldPosition(hv);
    const yaw = g.actor.root.rotation.y;
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    // straight-on front view, 0.45 m out, at head height
    g.look(hv.x + fx*0.45, hv.z + fz*0.45,
      Math.atan2(-(hv.x-(hv.x+fx*0.45)), -(hv.z-(hv.z+fz*0.45))), 0.0, hv.y + 0.03);
    // hold the mouth wide open so the placement is unambiguous
    g.actor.face.mouth.scale.y = 1.6;
    return 1;
  })()`);
  await sleep(250);

  // head box in root space: y 1.135 .. 1.45
  const ys = [1.20, 1.23, 1.26, 1.29];
  for (const y of ys) {
    await expr(`(()=>{
      const g = window.__game, THREE = g.THREE;
      const head = g.actor.bones.head;
      const root = g.actor.root;
      const p = new THREE.Vector3(0.0, ${y}, 0.085);
      root.localToWorld(p);
      head.updateWorldMatrix(true, false);
      const inv = new THREE.Matrix4().copy(head.matrixWorld).invert();
      g.actor.face.mouth.position.copy(p.applyMatrix4(inv));
      g.actor.face.mouth.scale.y = 1.6;
    })()`);
    await sleep(120);
    await shot(`mouth_${y}.png`);
    console.log('wrote mouth_' + y + '.png');
  }
  ws.close(); process.exit(0);
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });