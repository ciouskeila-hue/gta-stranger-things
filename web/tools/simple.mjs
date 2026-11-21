import { connect, evaluate, sleep } from './cdp.mjs';
const c = await connect();
await c.send('Page.enable'); await c.send('Runtime.enable');
const url = process.argv[2];
await c.send('Page.navigate', { url });
await sleep(3000);
const m = await evaluate(c.send, `new Promise(res => { let n=0,t0=performance.now();
  function tick(){ n++; if (performance.now()-t0<3000) requestAnimationFrame(tick); else res(+(n/((performance.now()-t0)/1000)).toFixed(1)); }
  requestAnimationFrame(tick); })`);
console.log(url, '->', m, 'fps');
c.close(); process.exit(0);
