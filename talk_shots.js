// Real cutscene, real timing: screenshot the player repeatedly while a Mike
// line is being spoken, using the in-game over-the-shoulder camera pulled in
// closer so the mouth is legible.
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
  await send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 640, deviceScaleFactor: 1, mobile: false });
  await expr(`(()=>{['hud','quest','minimap','hpbar','prompt','chapters','mapview'].forEach(id=>{const e=document.getElementById(id);if(e)e.style.display='none';});return 1;})()`);

  const st = await expr(`(async()=>{
    const g = window.__game;
    g.state.running = true;
    document.getElementById('start').classList.add('hidden');
    g.resetStory(); localStorage.removeItem('hawkins.season1');
    ['m01','m02','m03','m04','m05','m06','m07','m08','m09'].forEach(x=>g.story.done.add(x));
    g.markMission('m10');
    const m = g.story.marker;
    g.teleport(m.x, m.z, 0);
    g.look(m.x, m.z, Math.PI, -0.06, 1.6);
    await new Promise(r=>setTimeout(r,1500));
    // skip narration + first Mike line so a long Mike line is on screen
    for (let i=0;i<3;i++){
      window.dispatchEvent(new KeyboardEvent('keydown',{code:'Space',bubbles:true}));
      await new Promise(r=>setTimeout(r,420));
    }
    return { who: document.getElementById('subName').textContent,
             text: document.getElementById('subText').textContent };
  })()`);
  console.log(JSON.stringify(st));
  for (let i = 0; i < 8; i++) {
    await shot(`talk_${i}.png`);
    const s = await expr(`(()=>{const g=window.__game;const f=g.actor.face;
      const l=g.cineStandIn; const lf=l&&l.userData.face;
      return {heroOpen:+f.open.toFixed(2), lisOpen:lf?+lf.open.toFixed(2):null,
        lisSy:lf?+lf.mouth.scale.y.toFixed(2):null,
        talking:g.cineTalking, who:document.getElementById('subName').textContent};})()`);
    console.log(i, JSON.stringify(s));
    await sleep(230);
  }
  ws.close(); process.exit(0);
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });