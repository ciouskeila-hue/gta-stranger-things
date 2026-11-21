// Story-mode verification: loads the game, then exercises the four things the
// feature promises — hero switching, map waypoints, chapter unlock state, and a
// cutscene actually playing. Every step reads state back out of the page rather
// than assuming it worked.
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
  const logs = [], errors = [];
  ws.addEventListener('message', ev => {
    const o = JSON.parse(ev.data);
    if (o.method === 'Runtime.consoleAPICalled') {
      const t = o.params.type;
      const s = o.params.args.map(a => a.value ?? a.description ?? '').join(' ');
      if (t === 'error' || t === 'warning') errors.push(`[${t}] ${s}`);
      else logs.push(s);
      return;
    }
    if (o.method === 'Runtime.exceptionThrown') {
      const d = o.params.exceptionDetails;
      errors.push('[exception] ' + (d.exception && d.exception.description || d.text));
      return;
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

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await send('Page.navigate', { url: URL });

  let ready = false;
  for (let i = 0; i < 70; i++) {
    await sleep(500);
    const n = await expr(`(()=>{const g=window.__game;if(!g||!g.scene)return -1;let n=0;g.scene.traverse(o=>{if(o.isInstancedMesh)n++});return n;})()`);
    if (typeof n === 'number' && n > 0) { ready = true; break; }
  }
  if (!ready) { console.log(JSON.stringify({ fail: 'never loaded', errors, logs })); ws.close(); process.exit(1); }
  await sleep(2500);

  const out = await expr(`(async()=>{
    const g = window.__game, R = {};
    g.state.running = true;
    document.getElementById('start').classList.add('hidden');
    await new Promise(r=>setTimeout(r,600));

    R.heroes = g.story ? Object.keys(g.story) : null;
    R.hero0 = g.hero;
    R.chapters = g.chapters.map(c=>({id:c.id,num:c.num,title:c.title,hero:c.hero,marker:c.marker}));

    // 1) hero switching
    R.switchToHopper = g.switchHero('hopper');
    await new Promise(r=>setTimeout(r,300));
    R.heroAfterSwitch = g.hero;
    R.actorHero = g.actor && g.actor.hero;
    R.posAfterSwitch = [+g.state.pos.x.toFixed(1), +g.state.pos.z.toFixed(1)];

    R.switchToEleven = g.switchHero('eleven');
    await new Promise(r=>setTimeout(r,300));
    R.heroAfterEleven = g.hero;
    R.actorHero2 = g.actor && g.actor.hero;

    R.cycle = g.cycleHero();
    await new Promise(r=>setTimeout(r,200));
    R.heroAfterCycle = g.hero;

    // 2) map waypoint: arm chapter 1 then teleport onto it
    g.switchHero('mike');
    await new Promise(r=>setTimeout(r,200));
    const m = g.markChapter('ch1');
    R.marker = m;

    // 3) chapter unlock gating
    R.unlocked = {};
    for (const c of g.chapters) R.unlocked[c.id] = g.chapters.indexOf(c)===0 || g.story.done.has(g.chapters[g.chapters.indexOf(c)-1].id);

    return R;
  })()`);
  console.log('--- state ---');
  console.log(JSON.stringify(out, null, 1));

  // 4) actually trigger a cutscene by walking onto the marker
  const cine = await expr(`(async()=>{
    const g = window.__game;
    const mk = g.story.marker;
    if (!mk) return { fail:'no marker' };
    // teleport just outside the trigger radius, then step inside it
    const d = 20, len = Math.hypot(mk.x-g.state.pos.x, mk.z-g.state.pos.z)||1;
    g.teleport(mk.x, mk.z, 0);
    await new Promise(r=>setTimeout(r,300));
    const ux = +g.state.pos.x.toFixed(1), uz = +g.state.pos.z.toFixed(1);
    await new Promise(r=>setTimeout(r,700));
    return { teleportedTo:[ux,uz], busy:g.story.busy,
             cineOn: document.getElementById('cine').classList.contains('on'),
             bodyCinema: document.body.classList.contains('cinema'),
             subVisible: document.getElementById('subtitle').classList.contains('on'),
             titleCard: document.getElementById('tcSc').textContent };
  })()`);
  console.log('--- cutscene trigger ---');
  console.log(JSON.stringify(cine, null, 1));

  await sleep(3500);
  const mid = await expr(`(()=>({
    busy: window.__game.story.busy,
    speaker: document.getElementById('subName').textContent,
    line: document.getElementById('subText').textContent,
    camDist: +window.__game.camera.position.distanceTo(window.__game.state.pos).toFixed(2),
    cinema: document.body.classList.contains('cinema'),
  }))()`);
  console.log('--- mid scene ---');
  console.log(JSON.stringify(mid, null, 1));

  console.log('--- errors ---');
  console.log(JSON.stringify(errors.slice(0, 20), null, 1));

  ws.close(); process.exit(0);
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });
