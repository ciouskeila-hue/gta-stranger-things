import { connect, evaluate, sleep } from './cdp.mjs';

const c = await connect();
await c.send('Page.enable');
await c.send('Runtime.enable');
await c.send('Page.navigate', { url: 'http://127.0.0.1:8080/index.html?autostart=1' });
await sleep(11000);

const measure = `new Promise(res => {
  let n=0, t0=performance.now();
  function tick(){ n++; if (performance.now()-t0 < 2500) requestAnimationFrame(tick); else res(+(n/((performance.now()-t0)/1000)).toFixed(1)); }
  requestAnimationFrame(tick);
})`;
async function v(name, setup, undo) {
  await evaluate(c.send, setup); await sleep(400);
  console.log(name, await evaluate(c.send, measure));
  if (undo) await evaluate(c.send, undo); await sleep(300);
}
// resize to 800x450 to see if it's fill-bound
await v('size 800x450', 'window.__game.renderer.setPixelRatio(1); window.__game.renderer.setSize(800,450); window.__game.camera.aspect=800/450; window.__game.camera.updateProjectionMatrix();');
await v('size 400x225', 'window.__game.renderer.setSize(400,225); window.__game.camera.aspect=400/225; window.__game.camera.updateProjectionMatrix();');
await v('restore 1600 shadowOff', 'window.__game.renderer.setSize(1600,900); window.__game.camera.aspect=1600/900; window.__game.camera.updateProjectionMatrix(); window.__game.renderer.shadowMap.enabled=false;');
await v('shadowOn again', 'window.__game.renderer.shadowMap.enabled=true;');
// find what's big in scene
const scene = await evaluate(c.send, `(() => {
  const g = window.__game; const out = [];
  g.scene.traverse(o => { if (o.isMesh || o.isSkinnedMesh) {
    const pos = o.geometry.attributes.position;
    out.push({name:o.name||o.type, inst:!!o.isInstancedMesh, count:o.isInstancedMesh?o.count:1, verts:pos.count, mat:(o.material.name||o.material.type)});
  }});
  return out.sort((a,b)=>b.verts*(b.inst?b.count:1)-a.verts*(a.inst?a.count:1)).slice(0,15);
})()`);
console.log(JSON.stringify(scene));
c.close(); process.exit(0);