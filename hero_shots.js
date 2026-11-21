// Screenshot each hero after switching, so the body swap is verified visually
// rather than by reading actor.hero back out of the page.
const fs = require('fs');
const PORT = 9338;
const URL = 'http://127.0.0.1:8080/index.html';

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
  const shot = async n => {
    const r = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(n, Buffer.from(r.data, 'base64'));
    console.log('saved ' + n);
  };

  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await send('Page.bringToFront');
  await send('Page.navigate', { url: URL });
  for (let i = 0; i < 70; i++) {
    await sleep(500);
    const n = await expr(`(()=>{const g=window.__game;if(!g||!g.scene)return -1;let n=0;g.scene.traverse(o=>{if(o.isInstancedMesh)n++});return n;})()`);
    if (typeof n === 'number' && n > 0) break;
  }
  await sleep(2500);
  await expr(`(()=>{const g=window.__game; g.state.running=true;
    document.getElementById('start').classList.add('hidden'); g.resetStory();})()`);
  await sleep(500);

  for (const h of ['mike', 'hopper', 'eleven']) {
    await expr(`(()=>{const g=window.__game; g.switchHero('${h}');
      // face the camera at the body: stand back, look at him
      const p=g.state.pos; g.look(p.x+3.4, p.z+3.4, -2.35, -0.06, 1.7);})()`);
    await sleep(900);
    await shot(`shot_hero_${h}.png`);
    const info = await expr(`(()=>({hero:window.__game.hero,
      actorHero:window.__game.actor&&window.__game.actor.hero}))()`);
    console.log(h + ': ' + JSON.stringify(info));
  }
  ws.close(); process.exit(0);
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });
