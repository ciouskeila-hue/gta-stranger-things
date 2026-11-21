import { connect, evaluate, sleep } from './cdp.mjs';
const c = await connect();
await c.send('Page.enable'); await c.send('Runtime.enable');
await c.send('Page.navigate', { url: 'http://127.0.0.1:8080/index.html?autostart=1' });
await sleep(12000);
const r = await evaluate(c.send, `(() => window.__game.scene.children.map((o,i)=>({i,type:o.type,name:o.name,visible:o.visible,children:o.children.length,mats:(o.material&&o.material.name)||''})))()`);
console.log(JSON.stringify(r));
c.close(); process.exit(0);