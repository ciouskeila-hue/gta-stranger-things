// FPS probe that waits for vegetation to actually exist before measuring, and
// captures console output so the [veg] decimation lines (with their timing) are
// visible. The previous probe measured 1.5 s after __game appeared, which is
// before the 7.7 MB tree GLBs finish loading, so it was timing the loader, not
// the frame loop.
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
  const logs = [];
  ws.addEventListener('message', ev => {
    const o = JSON.parse(ev.data);
    if (o.method === 'Runtime.consoleAPICalled') {
      logs.push(o.params.args.map(a => a.value ?? a.description ?? '').join(' '));
      return;
    }
    if (o.id && pending.has(o.id)) {
      const { res, rej } = pending.get(o.id);
      pending.delete(o.id);
      o.error ? rej(new Error(JSON.stringify(o.error))) : res(o.result);
    }
  });
  const send = (m, p = {}) => new Promise((res, rej) => {
    const my = ++id;
    pending.set(my, { res, rej });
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
  await send('Page.bringToFront');
  await send('Page.navigate', { url: URL });

  // Wait for the game object AND for instanced vegetation to be in the scene.
  let veg = 0;
  for (let i = 0; i < 60; i++) {
    await new Promise(r => setTimeout(r, 500));
    const n = await expr(`(()=>{ const g=window.__game; if(!g||!g.scene) return -1; let n=0; g.scene.traverse(o=>{ if(o.isInstancedMesh) n++; }); return n; })()`);
    if (typeof n === 'number' && n > 0) { veg = n; break; }
  }
  if (!veg) { console.log(JSON.stringify({ fail: 'no vegetation after 30s', logs: logs.slice(-20) })); ws.close(); process.exit(1); }

  // let the loader/decimation fully finish before timing frames
  await new Promise(r => setTimeout(r, 3000));

  const out = await expr(`(async()=>{
    const g = window.__game;
    g.state.running = true;
    await new Promise(r=>setTimeout(r,1000));
    let n=0; const t0=performance.now();
    await new Promise(res=>{ (function c(){ n++; if(performance.now()-t0<4000) requestAnimationFrame(c); else res(); })(); });
    const ms = performance.now()-t0;
    const i = g.renderer.info;
    return { fps:+(n/(ms/1000)).toFixed(1), frames:n, ms:Math.round(ms),
      calls:i.render.calls, tris:i.render.triangles, physReady:g.physReady };
  })()`);

  console.log(JSON.stringify({ vegMeshes: veg, ...out, logs: logs.filter(l => /veg|tree|Error|error/.test(l)).slice(-25) }, null, 1));
  ws.close(); process.exit(0);
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });
