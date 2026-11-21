// Screenshot a live cutscene at several points so the mouth and hands can be
// checked by eye, not just by numbers.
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
    if (o.id && pending.has(o.id)) {
      const { res, rej } = pending.get(o.id); pending.delete(o.id);
      o.error ? rej(new Error(JSON.stringify(o.error))) : res(o.result);
    }
  });
  const send = (m, p = {}) => new Promise((res, rej) => {
    const my = ++id; pending.set(my, { res, rej });
    ws.send(JSON.stringify({ id: my, method: m, params: p }));
  });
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
  await sleep(2500);
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });

  // Start m10 (Mike ↔ Eleven) — both have distinctive gestures.
  const r = await expr(`(async()=>{
    const g = window.__game;
    g.state.running = true;
    document.getElementById('start').classList.add('hidden');
    g.resetStory(); localStorage.removeItem('hawkins.season1');
    // unlock through m09 so m10 is available
    ['m01','m02','m03','m04','m05','m06','m07','m08','m09'].forEach(id=>g.story.done.add(id));
    g.markMission('m10');
    const m = g.story.marker;
    g.teleport(m.x, m.z, 0);
    // face a fixed direction so the shot is repeatable
    g.look(m.x, m.z, Math.PI, -0.06, 1.6);
    return { marker:m, avail:g.availableMissions(g.story.done).map(x=>x.id) };
  })()`);
  console.log(JSON.stringify(r));

  // wait through the title card
  await sleep(1600);
  await shot('shot_01_narr.png');
  // line 1 - narration
  await expr(`window.dispatchEvent(new KeyboardEvent('keydown',{code:'Space',bubbles:true}))`);
  await sleep(700);
  await shot('shot_02_mike.png');
  await sleep(1200);
  await shot('shot_03_mike2.png');
  await expr(`window.dispatchEvent(new KeyboardEvent('keydown',{code:'Space',bubbles:true}))`);
  await sleep(900);
  await shot('shot_04.png');
  await expr(`window.dispatchEvent(new KeyboardEvent('keydown',{code:'Space',bubbles:true}))`);
  await sleep(900);
  await shot('shot_05.png');
  const st = await expr(`(()=>{const g=window.__game;return {busy:g.story.busy, sub:document.getElementById('subText').textContent, who:document.getElementById('subName').textContent};})()`);
  console.log(JSON.stringify(st));
  ws.close(); process.exit(0);
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });