// End-to-end story test for the mission system: arm m01, walk onto it, confirm
// the scene plays, the mission marks done, the next one unlocks, mouths and
// gestures actually animate, and the save survives a reload.
const PORT = 9338;
const URL = 'http://127.0.0.1:8080/index.html';

(async () => {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find(t => t.type === 'page');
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

  const boot = async () => {
    await send('Page.enable');
    await send('Runtime.enable');
    await send('Emulation.setFocusEmulationEnabled', { enabled: true });
    await send('Page.bringToFront');
    await send('Page.navigate', { url: URL });
    for (let i = 0; i < 70; i++) {
      await sleep(500);
      const n = await expr(`(()=>{const g=window.__game;if(!g||!g.scene)return -1;let n=0;g.scene.traverse(o=>{if(o.isInstancedMesh)n++});return n;})()`);
      if (typeof n === 'number' && n > 0) return true;
    }
    return false;
  };

  if (!await boot()) { console.log(JSON.stringify({ fail: 'load' })); process.exit(1); }
  await sleep(2500);

  const before = await expr(`(()=>{const g=window.__game;return {
    missions:g.missions.length, acts:g.acts.length,
    avail:g.availableMissions(g.story.done).map(m=>m.id),
  };})()`);
  console.log('catalog:', JSON.stringify(before));

  const r1 = await expr(`(async()=>{
    const g = window.__game;
    g.state.running = true;
    document.getElementById('start').classList.add('hidden');
    g.resetStory();
    localStorage.removeItem('hawkins.season1');
    await new Promise(r=>setTimeout(r,300));
    g.markMission('m01');
    const m = g.story.marker;
    g.teleport(m.x, m.z, 0);
    await new Promise(r=>setTimeout(r,900));
    return { busy:g.story.busy, marker:m, quest:document.getElementById('questObj').textContent };
  })()`);
  console.log('trigger:', JSON.stringify(r1));

  // click through every line, sampling the mouth scale to prove it moves
  let lines = [], mouthMin = 9, mouthMax = -9, armMin = 9, armMax = -9;
  for (let i = 0; i < 40; i++) {
    const s = await expr(`(()=>{
      const g=window.__game;
      const l = g.cineStandIn;
      const face = g.actor && g.actor.face;
      const lf = l && l.userData && l.userData.face;
      const m = Math.max(face?face.mouth.scale.y:0, lf?lf.mouth.scale.y:0);
      const arm = (g.actor && g.actor.bones.armR) ? g.actor.bones.armR.rotation.x : 0;
      return {busy:g.story.busy, m, arm,
        who:document.getElementById('subName').textContent,
        text:document.getElementById('subText').textContent};
    })()`);
    if (!s || s.__err) { console.log('sample err:', JSON.stringify(s)); break; }
    if (!s.busy) break;
    if (s.text) lines.push((s.who || '旁白') + ': ' + s.text);
    if (typeof s.m === 'number') { mouthMin = Math.min(mouthMin, s.m); mouthMax = Math.max(mouthMax, s.m); }
    if (typeof s.arm === 'number') { armMin = Math.min(armMin, s.arm); armMax = Math.max(armMax, s.arm); }
    await expr(`(()=>{const e=new KeyboardEvent('keydown',{code:'Space',bubbles:true});window.dispatchEvent(e);})()`);
    await sleep(180);
  }
  console.log('lines seen: ' + lines.length);
  lines.slice(0, 4).forEach(l => console.log('  ' + l));
  console.log('mouth scale.y range: ' + mouthMin.toFixed(3) + ' .. ' + mouthMax.toFixed(3));
  console.log('armR rotation.x range: ' + armMin.toFixed(3) + ' .. ' + armMax.toFixed(3));

  await sleep(1200);
  const after = await expr(`(()=>{const g=window.__game;return {
    done:[...g.story.done], busy:g.story.busy, marker:g.story.marker,
    questCh:document.getElementById('questCh').textContent,
    quest:document.getElementById('questObj').textContent,
    avail:g.availableMissions(g.story.done).map(m=>m.id),
    saved: localStorage.getItem('hawkins.season1'),
  };})()`);
  console.log('after mission:', JSON.stringify(after, null, 1));

  // reload and confirm persistence
  if (!await boot()) { console.log('reload failed'); process.exit(1); }
  await sleep(2500);
  const persisted = await expr(`(()=>{const g=window.__game;return {
    done:[...g.story.done], hero:g.hero, actorHero:g.actor&&g.actor.hero,
    avail:g.availableMissions(g.story.done).map(m=>m.id),
  };})()`);
  console.log('after reload:', JSON.stringify(persisted, null, 1));
  console.log('errors:', JSON.stringify(errors.slice(0, 10)));
  ws.close(); process.exit(0);
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });