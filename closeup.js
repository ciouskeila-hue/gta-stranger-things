// Close-up of whoever is talking, so the mouth and arms can be judged by eye.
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
  const shot = async name => {
    const r = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(name, Buffer.from(r.data, 'base64'));
    console.log('wrote ' + name);
  };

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
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });

  const setup = await expr(`(async()=>{
    const g = window.__game;
    g.state.running = true;
    document.getElementById('start').classList.add('hidden');
    g.resetStory(); localStorage.removeItem('hawkins.season1');
    ['m01','m02','m03','m04','m05','m06','m07','m08','m09'].forEach(x=>g.story.done.add(x));
    g.markMission('m10');
    const m = g.story.marker;
    g.teleport(m.x, m.z, 0);
    g.look(m.x, m.z, Math.PI, -0.06, 1.6);
    await new Promise(r=>setTimeout(r,1600));
    // Place the camera BEFORE advancing lines: each line advances on its own
    // timer, and a CDP round-trip plus a screenshot lands a second later — by
    // then the speaker has changed. Three-quarter front view, aimed at his head.
    const place = () => {
      const p = g.actor.root.position;
      const yaw = g.actor.root.rotation.y;
      // actors face +Z rotated by root.rotation.y (updatePlayer writes
      // atan2(vel.x, vel.z)), so forward is (+sin, +cos)
      const fx = Math.sin(yaw), fz = Math.cos(yaw);       // his forward
      const rx = -Math.cos(yaw), rz = Math.sin(yaw);      // his right
      const camX = p.x + fx * 1.95 + rx * 0.85;
      const camZ = p.z + fz * 1.95 + rz * 0.85;
      const dx = p.x - camX, dz = p.z - camZ;
      g.look(camX, camZ, Math.atan2(-dx, -dz), -0.02, 1.56);
    };
    place();
    for (let i=0;i<8;i++){
      if (document.getElementById('subName').textContent === '麦克') break;
      window.dispatchEvent(new KeyboardEvent('keydown',{code:'Space',bubbles:true}));
      await new Promise(r=>setTimeout(r,300));
    }
    place();
    return { who: document.getElementById('subName').textContent,
             text: document.getElementById('subText').textContent,
             talking: !!g.cineTalking };
  })()`);
  console.log(JSON.stringify(setup));
  await sleep(300);
  for (let i = 0; i < 4; i++) { await shot(`close_${i}.png`); await sleep(260); }

  // tight head shot: is the mouth actually opening?
  await expr(`(()=>{
    const g = window.__game;
    const p = g.actor.root.position, yaw = g.actor.root.rotation.y;
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const rx = -Math.cos(yaw), rz = Math.sin(yaw);
    g.look(p.x + fx*0.72 + rx*0.30, p.z + fz*0.72 + rz*0.30,
           Math.atan2(-(p.x-(p.x+fx*0.72+rx*0.30)), -(p.z-(p.z+fz*0.72+rz*0.30))), 0.13, 1.62);
  })()`);
  await sleep(200);
  for (let i = 0; i < 3; i++) { await shot(`head_${i}.png`); await sleep(200); }
  ws.close(); process.exit(0);
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });