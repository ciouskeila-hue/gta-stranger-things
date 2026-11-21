import { connect, evaluate, sleep } from './cdp.mjs';

const c = await connect();
await c.send('Page.enable');
await c.send('Runtime.enable');
await c.send('Page.navigate', { url: 'http://127.0.0.1:8080/index.html?autostart=1' });
await sleep(11000);

const measure = `new Promise(res => {
  let n=0, t0=performance.now();
  function tick(){ n++; if (performance.now()-t0 < 3000) requestAnimationFrame(tick); else res(+(n/((performance.now()-t0)/1000)).toFixed(1)); }
  requestAnimationFrame(tick);
})`;

async function variant(name, setup, teardown) {
  await evaluate(c.send, setup);
  await sleep(500);
  const fps = await evaluate(c.send, measure);
  console.log(name, fps);
  if (teardown) await evaluate(c.send, teardown);
  await sleep(300);
}

await variant('baseline', '1');
await variant('no shadow', 'window.__game.renderer.shadowMap.enabled=false; window.__game.scene.traverse(o=>{if(o.isMesh)o.material&&(o.material.needsUpdate=true)});', 'window.__game.renderer.shadowMap.enabled=true;');
await variant('pr 0.7', 'window.__game.renderer.setPixelRatio(0.7); window.__game.renderer.setSize(innerWidth,innerHeight);', 'window.__game.renderer.setPixelRatio(1); window.__game.renderer.setSize(innerWidth,innerHeight);');
await variant('no veg', 'window.__game.scene.traverse(o=>{if(o.isInstancedMesh && o.geometry.attributes.position.count>50000)o.visible=false});');
await variant('lower res + pr.7', 'window.__game.renderer.setPixelRatio(0.65); window.__game.renderer.setSize(innerWidth,innerHeight);');
c.close(); process.exit(0);
