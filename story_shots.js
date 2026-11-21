// Screenshot the game mid-cutscene so the two-shot framing can be checked by
// eye, not inferred from camera coordinates. Saves PNGs next to this script.
const fs = require('fs');
const PORT = 9338;
const URL = 'http://127.0.0.1:8080/index.html';

(async () => {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find(t => t.type === 'page');
  if (!page) { console.error('FAIL no page target'); process.exit(1); }
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });

  let id = 0;
  const pending = new Map();
  const errors = [];
  ws.addEventListener('message', ev => {
    const o = JSON.parse(ev.data);
    if (o.method === 'Runtime.exceptionThrown') {
      const d = o.params.exceptionDetails;
      errors.push((d.exception && d.exception.description) || d.text);
    }
    if (o.id && pending.has(o.id)) {
      const { res, rej } = pending.get(o.id);
      pending.delete(o.id);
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
    console.log('saved ' + name);
  };

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await send('Page.bringToFront');
  await send('Page.navigate', { url: URL });

  let ready = false;
  for (let i = 0; i < 70; i++) {
    await sleep(500);
    const n = await expr(`(()=>{const g=window.__game;if(!g||!g.scene)return -1;let n=0;g.scene.traverse(o=>{if(o.isInstancedMesh)n++});return n;})()`);
    if (typeof n === 'number' && n > 0) { ready = true; break; }
  }
  if (!ready) { console.log(JSON.stringify({ fail: 'never loaded', errors })); ws.close(); process.exit(1); }
  await sleep(2500);

  // free roam, third person
  await expr(`(()=>{const g=window.__game; g.state.running=true; document.getElementById('start').classList.add('hidden');})()`);
  await sleep(700);
  await shot('shot_freeroam.png');

  // world map with chapter pins
  await expr(`window.__game.openMap()`);
  await sleep(900);
  await shot('shot_map.png');
  await expr(`window.__game.closeMap()`);
  await sleep(400);

  // trigger chapter 1 and shoot the two-shot
  await expr(`(()=>{const g=window.__game; g.resetStory(); g.switchHero('mike'); g.markChapter('ch1'); const m=g.story.marker; g.teleport(m.x,m.z,0);})()`);
  await sleep(4200);          // past the title card
  await shot('shot_cinema.png');

  const state = await expr(`(()=>{
    const g=window.__game, c=g.scene.getObjectByName('__listener');
    let listener=null;
    g.scene.traverse(o=>{ if(o.name==='__listener') listener=o; });
    return { busy:g.story.busy, line:document.getElementById('subText').textContent,
             speaker:document.getElementById('subName').textContent,
             camY:+g.camera.position.y.toFixed(2),
             cineOn:document.getElementById('cine').classList.contains('on') };
  })()`);
  console.log(JSON.stringify(state, null, 1));

  await sleep(3000);
  await shot('shot_cinema2.png');
  console.log('errors: ' + JSON.stringify(errors.slice(0,10)));
  ws.close(); process.exit(0);
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });
