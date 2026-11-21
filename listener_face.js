// Real cutscene, camera parked on the listener's face while she speaks.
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
  await send('Emulation.setDeviceMetricsOverride', { width: 720, height: 720, deviceScaleFactor: 1, mobile: false });
  await expr(`(()=>{['hud','quest','minimap','hpbar','chapters','mapview'].forEach(id=>{const e=document.getElementById(id);if(e)e.style.display='none';});return 1;})()`);

  await expr(`(async()=>{
    const g = window.__game;
    g.state.running = true;
    document.getElementById('start').classList.add('hidden');
    g.resetStory(); localStorage.removeItem('hawkins.season1');
    // m03 has four speakers and long lines, so a scene lasts long enough to
    // photograph the listener instead of racing the last subtitle.
    g.markMission('m03');
    const m = g.story.marker;
    g.teleport(m.x, m.z, 0);
    g.state.yaw = Math.PI; g.state.pitch = -0.05;
    await new Promise(r=>setTimeout(r,1500));
    window.__parkOn = () => {
      const g2 = window.__game;
      const l = g2.cineStandIn;
      if (!l) return null;
      const THREE = g2.THREE;
      const head = l.userData.bones.head; head.updateWorldMatrix(true, false);
      const hv = new THREE.Vector3(); head.getWorldPosition(hv);
      const yaw = l.rotation.y;
      const fx = Math.sin(yaw), fz = Math.cos(yaw);
      g2.state.freecam = true;
      // 1.25 m: a 'command' gesture throws the forearm up, and at 0.6 m the arm
      // fills the frame before the face does
      g2.camera.fov = 30; g2.camera.updateProjectionMatrix();
      g2.look(hv.x + fx*1.25, hv.z + fz*1.25,
        Math.atan2(-(hv.x-(hv.x+fx*1.25)), -(hv.z-(hv.z+fz*1.25))), -0.02, hv.y - 0.02);
      return document.getElementById('subName').textContent;
    };
    return 1;
  })()`);
  // Lines auto-advance on their own timer; pressing Space here would end the
  // scene before a second frame lands. Park the camera and let it play.
  await sleep(1500);
  const parked = await expr(`(()=>{ try { return window.__parkOn(); } catch(e) { return 'ERR '+e.message; } })()`);
  console.log('parked on', parked);
  await sleep(300);

  for (let i = 0; i < 14; i++) {
    await shot(`lis_${i}.png`);
    const s = await expr(`(()=>{const g=window.__game;const l=g.cineStandIn;const lf=l&&l.userData.face;
      return {who:document.getElementById('subName').textContent,
        open:lf?+lf.open.toFixed(2):null, sy:l?+l.userData.face.mouth.scale.y.toFixed(2):null, busy:g.story.busy};})()`);
    console.log(i, JSON.stringify(s));
    if (!s.busy) break;
    await sleep(320);
  }
  ws.close(); process.exit(0);
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });