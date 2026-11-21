// Split the frame cost: baseline vs no-shadows vs pixelRatio 1 vs no-foliage.
// Each variant is measured with real rAF frame counting over a wall-clock window.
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

  let ready = false;
  for (let i = 0; i < 40; i++) {
    await new Promise(r => setTimeout(r, 700));
    if (await expr('!!window.__game') === true) { ready = true; break; }
  }
  if (!ready) { console.log(JSON.stringify({ fail: 'no __game' })); ws.close(); process.exit(1); }

  const out = await expr(`(async()=>{
    const g = window.__game, R = g.renderer, S = g.scene;
    g.state.running = true;
    await new Promise(r=>setTimeout(r,1500));

    const measure = async (ms=2500)=>{
      let n=0; const t0=performance.now();
      await new Promise(res=>{ (function c(){ n++; if(performance.now()-t0<ms) requestAnimationFrame(c); else res(); })(); });
      return +(n/((performance.now()-t0)/1000)).toFixed(1);
    };

    const veg = [];
    S.traverse(o=>{ if(o.isInstancedMesh && /tree|fir|leaf|twig|bark/.test((o.material&&o.material.name)||'')) veg.push(o); });

    const base = await measure();
    const baseTris = R.info.render.triangles, baseCalls = R.info.render.calls;

    // 1) shadows off
    const sm = R.shadowMap.enabled;
    R.shadowMap.enabled = false;
    S.traverse(o=>{ if(o.material) o.material.needsUpdate = true; });
    const noShadow = await measure();
    R.shadowMap.enabled = sm;
    S.traverse(o=>{ if(o.material) o.material.needsUpdate = true; });

    // 2) pixel ratio 1
    const pr = R.getPixelRatio();
    R.setPixelRatio(1);
    const pr1 = await measure();
    R.setPixelRatio(pr);

    // 3) vegetation hidden
    const vis = veg.map(o=>o.visible);
    veg.forEach(o=>o.visible=false);
    const noVeg = await measure();
    veg.forEach((o,i)=>o.visible=vis[i]);

    // 4) vegetation not casting shadows
    const cs = veg.map(o=>o.castShadow);
    veg.forEach(o=>o.castShadow=false);
    const noVegShadow = await measure();
    veg.forEach((o,i)=>o.castShadow=cs[i]);

    return {
      dpr: devicePixelRatio, size:[innerWidth,innerHeight], pixelRatio:R.getPixelRatio(),
      shadowMapSize: g.scene && (()=>{ let s=null; S.traverse(o=>{ if(o.isDirectionalLight&&o.castShadow) s=[o.shadow.mapSize.x,o.shadow.mapSize.y]; }); return s; })(),
      vegMeshes: veg.length,
      vegCasting: cs.filter(Boolean).length,
      fps: { base, noShadow, pr1, noVeg, noVegShadow },
      tris: baseTris, calls: baseCalls
    };
  })()`);
  console.log(JSON.stringify(out, null, 1));
  ws.close(); process.exit(0);
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });
