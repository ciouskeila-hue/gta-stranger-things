// Truthful FPS probe: navigates the CDP page to the game, un-throttles the tab,
// then counts real rAF frames against performance.now() (the HUD counter used to
// derive fps from a dt that was already clamped to 0.05 s, so it lied).
const PORT = 9338;
const URL = 'http://127.0.0.1:8080/index.html';

(async () => {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find(t => t.type === 'page');
  if (!page) { console.error('FAIL no page target'); process.exit(1); }
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const send = (m, p = {}) => new Promise((res, rej) => {
    const my = ++id;
    const on = ev => {
      const o = JSON.parse(ev.data);
      if (o.id !== my) return;
      ws.removeEventListener('message', on);
      o.error ? rej(new Error(JSON.stringify(o.error))) : res(o.result);
    };
    ws.addEventListener('message', on);
    ws.send(JSON.stringify({ id: my, method: m, params: p }));
  });
  const expr = async c => {
    const r = await send('Runtime.evaluate', { expression: c, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) return { __err: JSON.stringify(r.exceptionDetails).slice(0, 900) };
    return r.result.value;
  };

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await send('Page.navigate', { url: URL });

  // wait for the game object to exist
  let ready = false;
  for (let i = 0; i < 40; i++) {
    await new Promise(r => setTimeout(r, 700));
    const ok = await expr('!!window.__game');
    if (ok === true) { ready = true; break; }
  }
  if (!ready) { console.log(JSON.stringify({ fail: 'no __game after 28s' })); ws.close(); process.exit(1); }

  const out = await expr(`(async()=>{
    const g = window.__game;
    g.state.running = true;
    await new Promise(r=>setTimeout(r,1500));
    // real frame count over a wall-clock window
    let n = 0; const t0 = performance.now();
    await new Promise(res=>{ (function c(){ n++; if(performance.now()-t0 < 4000) requestAnimationFrame(c); else res(); })(); });
    const ms = performance.now()-t0;
    const i = g.renderer.info;
    // top triangle consumers
    const byMat = new Map();
    g.scene.traverse(o=>{
      if(!o.isMesh) return;
      const geo=o.geometry; if(!geo||!geo.index&&!geo.attributes.position) return;
      const tri=(geo.index?geo.index.count:geo.attributes.position.count)/3;
      const inst=o.isInstancedMesh?o.count:1;
      const key=(o.material&&o.material.name)||o.name||'?';
      const e=byMat.get(key)||{tri:0,inst:0,meshes:0};
      e.tri+=tri*inst; e.inst+=inst; e.meshes++;
      byMat.set(key,e);
    });
    const top=[...byMat.entries()].sort((a,b)=>b[1].tri-a[1].tri).slice(0,8)
      .map(([k,v])=>({mat:k, tris:Math.round(v.tri), inst:v.inst, meshes:v.meshes}));
    return {
      fps:+(n/(ms/1000)).toFixed(1),
      frames:n, ms:Math.round(ms),
      calls:i.render.calls, tris:i.render.triangles,
      programs:i.programs?i.programs.length:null,
      physReady:g.physReady,
      pos:[+g.state.pos.x.toFixed(1),+g.state.pos.y.toFixed(2),+g.state.pos.z.toFixed(1)],
      top
    };
  })()`);
  console.log(JSON.stringify(out, null, 1));
  ws.close(); process.exit(0);
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });
