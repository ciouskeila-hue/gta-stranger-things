// Probe whether the gesture actually moves the arm bones in world space while a
// hero line is on screen. Ranges alone are ambiguous: a rotation that reads as
// "arm up" in one basis can be "arm spinning in place" in another.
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
    if (o.id && pending.has(o.id)) { const p = pending.get(o.id); pending.delete(o.id); o.error ? p.rej(new Error(JSON.stringify(o.error))) : p.res(o.result); }
  });
  const send = (m, p = {}) => new Promise((res, rej) => { const my = ++id; pending.set(my, { res, rej }); ws.send(JSON.stringify({ id: my, method: m, params: p })); });
  const expr = async c => {
    const r = await send('Runtime.evaluate', { expression: c, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) return { __err: (r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text };
    return r.result.value;
  };
  const sleep = ms => new Promise(r => setTimeout(r, ms));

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

  const out = await expr(`(async()=>{
    const THREE = window.__game.THREE, g = window.__game;
    g.state.running = true;
    document.getElementById('start').classList.add('hidden');
    g.resetStory(); localStorage.removeItem('hawkins.season1');
    ['m01','m02','m03','m04','m05','m06','m07','m08','m09'].forEach(x=>g.story.done.add(x));
    g.markMission('m10');
    const m = g.story.marker;
    g.teleport(m.x, m.z, 0);
    g.look(m.x, m.z, Math.PI, -0.06, 1.6);
    await new Promise(r=>setTimeout(r,1500));
    // advance to a 麦克 line
    for (let i=0;i<6;i++){
      const who = document.getElementById('subName').textContent;
      if (who === '麦克' && g.story.busy) break;
      window.dispatchEvent(new KeyboardEvent('keydown',{code:'Space',bubbles:true}));
      await new Promise(r=>setTimeout(r,400));
    }
    const who = document.getElementById('subName').textContent;
    const b = g.actor.bones;
    const samples = [];
    const hand = (bone) => {
      bone.updateWorldMatrix(true,false);
      const out = new THREE.Vector3();
      bone.getWorldPosition(out);
      return out;
    };
    for (let i=0;i<12;i++){
      const p = hand(b.armR), f = hand(b.forearmR);
      samples.push({ armY:+p.y.toFixed(3), foreY:+f.y.toFixed(3),
        foreZ:+f.z.toFixed(3), foreX:+f.x.toFixed(3) });
      await new Promise(r=>setTimeout(r,90));
    }
    return {
      who, busy: g.story.busy,
      talking: g.story && g.story.busy ? 'in-scene' : 'idle',
      gesture: g.actor.gesture,
      hasAxes: !!b.armR.userData.poseAxisM,
      samples,
    };
  })()`);
  console.log(JSON.stringify(out, null, 1));
  ws.close(); process.exit(0);
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });