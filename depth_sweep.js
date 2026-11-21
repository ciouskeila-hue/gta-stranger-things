// Sweep the mouth's depth (how far back from the nose tip) at the chosen
// height, photographing each, to find the point where it sits on the lips
// instead of inside the skull.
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
  await send('Emulation.setDeviceMetricsOverride', { width: 480, height: 520, deviceScaleFactor: 1, mobile: false });

  await expr(`(async()=>{
    const g = window.__game, THREE = g.THREE;
    g.state.running = true; g.state.freecam = true;
    document.getElementById('start').classList.add('hidden');
    const head = g.actor.bones.head; head.updateWorldMatrix(true,false);
    const hv = new THREE.Vector3(); head.getWorldPosition(hv);
    const yaw = g.actor.root.rotation.y;
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    g.look(hv.x + fx*0.38, hv.z + fz*0.38,
      Math.atan2(-(hv.x-(hv.x+fx*0.38)), -(hv.z-(hv.z+fz*0.38))), 0.0, 1.24);
    return 1;
  })()`);
  await sleep(200);

  const box = await expr(`(()=>{ const b = window.__game.actor.face.box; return { minY:b.min[1], maxY:b.max[1], maxZ:b.max[2] }; })()`);
  console.log('head box', JSON.stringify(box));
  for (const inset of [0.00, 0.06, 0.12, 0.18]) {
    await expr(`(()=>{
      const g = window.__game, THREE = g.THREE;
      const head = g.actor.bones.head, root = g.actor.root;
      const b = g.actor.face.box;
      const y = b.max[1] - (b.max[1]-b.min[1]) * 0.68;
      const z = b.max[2] - 0.26 * ${inset};
      root.localToWorld(new THREE.Vector3(0, y, z));
      const p = new THREE.Vector3(0, y, z); root.localToWorld(p);
      head.updateWorldMatrix(true,false);
      const inv = new THREE.Matrix4().copy(head.matrixWorld).invert();
      p.applyMatrix4(inv);
      g.actor.face.mouth.position.copy(p);
      g.actor.face.mouth.scale.y = 1.5;
    })()`);
    await sleep(140);
    await shot(`depth_${inset}.png`);
    console.log('wrote depth_' + inset + '.png');
  }
  ws.close(); process.exit(0);
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });