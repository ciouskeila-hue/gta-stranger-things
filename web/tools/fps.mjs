import { connect, evaluate, sleep } from './cdp.mjs';

const url = process.argv[2] || 'http://127.0.0.1:8080/index.html?autostart=1';
const wait = +(process.argv[3] || 12000);
const c = await connect();
await c.send('Page.enable');
await c.send('Runtime.enable');
await c.send('Page.navigate', { url });
await sleep(wait);
const info = await evaluate(c.send, `(() => {
  const g = window.__game;
  let gpu = 'n/a';
  try { const gl = g.renderer.getContext(); const d = gl.getExtension('WEBGL_debug_renderer_info'); gpu = d ? gl.getParameter(d.UNMASKED_RENDERER_WEBGL) : 'unknown'; } catch(e) {}
  return { gpu, errs: window.__errs || null, fpsText: document.getElementById('fps')?.textContent,
    draws: g.renderer.info.render.calls, tris: g.renderer.info.render.triangles,
    actor: !!g.actor, npcs: g.npcs.length, hud: document.getElementById('status')?.textContent };
})()`);
console.log(JSON.stringify(info));
const fps = await evaluate(c.send, `new Promise(res => {
  let n=0, t0=performance.now();
  function tick(){ n++; if (performance.now()-t0 < 4000) requestAnimationFrame(tick); else res({fps:+(n/((performance.now()-t0)/1000)).toFixed(1), frames:n}); }
  requestAnimationFrame(tick);
})`);
console.log('measured', JSON.stringify(fps));
c.close();
process.exit(0);
