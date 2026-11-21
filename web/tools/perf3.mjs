import { connect, evaluate, sleep } from './cdp.mjs';
const c = await connect();
await c.send('Page.enable'); await c.send('Runtime.enable');
await c.send('Page.navigate', { url: 'http://127.0.0.1:8080/index.html?autostart=1' });
await sleep(12000);
const measure = `new Promise(res => { let n=0,t0=performance.now();
  function tick(){ n++; if (performance.now()-t0<2500) requestAnimationFrame(tick); else res(+(n/((performance.now()-t0)/1000)).toFixed(1)); }
  requestAnimationFrame(tick); })`;
async function v(name, setup, undo) {
  await evaluate(c.send, setup); await sleep(600);
  const f = await evaluate(c.send, measure);
  console.log(name.padEnd(28), f);
  if (undo) await evaluate(c.send, undo); await sleep(400);
}
const g = 'window.__game';
await v('baseline', '1');
await v('shadows off', `${g}.renderer.shadowMap.enabled=false;`);
await v('shadows on', `${g}.renderer.shadowMap.enabled=true;`);
await v('veg off', `window.__veg.visible=false;`, `window.__veg.visible=true;`);
await v('veg off + shadow off', `window.__veg.visible=false; ${g}.renderer.shadowMap.enabled=false;`, `window.__veg.visible=true; ${g}.renderer.shadowMap.enabled=true;`);
await v('city hidden', `window.__city.visible=false;`, `window.__city.visible=true;`);
await v('ground hidden', `window.__ground.visible=false;`, `window.__ground.visible=true;`);
c.close(); process.exit(0);