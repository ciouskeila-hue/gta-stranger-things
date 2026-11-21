// Judgement shot: the real in-game over-the-shoulder camera, no freecam, so what
// is captured is what a player sees.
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
  await send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 675, deviceScaleFactor: 1, mobile: false });

  const st = await expr(`(async()=>{
    const g = window.__game;
    g.state.running = true;
    document.getElementById('start').classList.add('hidden');
    g.resetStory(); localStorage.removeItem('hawkins.season1');
    ['m01','m02','m03','m04','m05','m06','m07','m08','m09'].forEach(x=>g.story.done.add(x));
    g.markMission('m10');
    const m = g.story.marker;
    g.teleport(m.x, m.z, 0);
    g.state.freecam = false;
    g.state.yaw = Math.PI; g.state.pitch = -0.05;
    await new Promise(r=>setTimeout(r,1400));
    return { busy:g.story.busy, freecam:g.state.freecam };
  })()`);
  console.log('setup', JSON.stringify(st));

  for (let i = 0; i < 10; i++) {
    await shot(`real_${i}.png`);
    const s = await expr(`(()=>{const g=window.__game;const f=g.actor.face;const l=g.cineStandIn;const lf=l&&l.userData.face;
      return {who:document.getElementById('subName').textContent,
        heroOpen:+f.open.toFixed(2), lisOpen:lf?+lf.open.toFixed(2):null,
        cam:[+g.camera.position.x.toFixed(1),+g.camera.position.y.toFixed(1),+g.camera.position.z.toFixed(1)],
        busy:g.story.busy};})()`);
    console.log(i, JSON.stringify(s));
    if (!s.busy) break;
    await expr(`window.dispatchEvent(new KeyboardEvent('keydown',{code:'Space',bubbles:true}))`);
    await sleep(600);
  }
  ws.close(); process.exit(0);
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });