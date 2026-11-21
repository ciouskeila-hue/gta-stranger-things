// Front-of-face render of the player, mouth closed and open, to confirm the
// mouth sits on the face and that opening it reads as speaking.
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
  await send('Emulation.setDeviceMetricsOverride', { width: 520, height: 560, deviceScaleFactor: 1, mobile: false });
  // hide HUD so the face is unobstructed
  await expr(`(()=>{
    const ids = ['hud','quest','minimap','hpbar','prompt','chapters','mapview','endcard','cine','subtitle','titleCard'];
    ids.forEach(id => { const e = document.getElementById(id); if (e) e.style.display = 'none'; });
    document.querySelectorAll('canvas').forEach(c => { if (!c.closest('#minimap') && !c.closest('#mapview')) c.style.visibility='visible'; });
    const mm = document.getElementById('minimap'); if (mm) mm.style.display='none';
    return 1;
  })()`);

  for (const [tag, y, open] of [['front_closed', 1.20, 0.12], ['front_open', 1.20, 1.3], ['front_wide', 1.20, 2.0]]) {
    const r = await expr(`(async()=>{
      const g = window.__game, THREE = g.THREE;
      g.state.running = true; g.state.freecam = true;
      document.getElementById('start').classList.add('hidden');
      const head = g.actor.bones.head; head.updateWorldMatrix(true,false);
      const hv = new THREE.Vector3(); head.getWorldPosition(hv);
      const yaw = g.actor.root.rotation.y;
      const fx = Math.sin(yaw), fz = Math.cos(yaw);
      g.look(hv.x + fx*0.40, hv.z + fz*0.40,
        Math.atan2(-(hv.x-(hv.x+fx*0.40)), -(hv.z-(hv.z+fz*0.40))), 0.0, ${y});
      // freeze the face at the requested opening
      g.actor.face.lockY = ${open};
      g.actor.face.mouth.scale.y = ${open};
      const m = new THREE.Vector3(); g.actor.face.mouth.getWorldPosition(m);
      return { mouth: [+m.x.toFixed(3), +m.y.toFixed(3), +m.z.toFixed(3)], head: [+hv.x.toFixed(2), +hv.y.toFixed(2), +hv.z.toFixed(2)] };
    })()`);
    await sleep(200);
    await shot(`face_${tag}.png`);
    console.log(tag, JSON.stringify(r));
  }
  ws.close(); process.exit(0);
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });