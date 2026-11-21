// Asset library scraper.
//
// The generate page only ever loads the model it is currently showing, so once
// a project is left the signed GLB URL is gone from the resource timeline. The
// assets page, however, loads a `studio_mesh.webp` thumbnail per project from
// the same dated folder as the GLB. Take that folder, swap the filename, and
// the signed model URL falls out.
//
//   node tripo_assets_grab.js [nameFilter]
//
// Prints every candidate GLB URL and writes the newest to models_raw/<slug>.url.
const PORT = +(process.env.CDP_PORT || 9335);

async function main() {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find(t => t.type === 'page' && /\/zh\/assets/.test(t.url))
            || list.find(t => t.type === 'page' && /studio\.tripo3d/.test(t.url));
  if (!page) throw new Error('no tripo page');

  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const send = (m, p = {}) => new Promise((resolve) => {
    const my = ++id;
    const on = ev => {
      const j = JSON.parse(ev.data);
      if (j.id !== my) return;
      ws.removeEventListener('message', on);
      resolve(j.result);
    };
    ws.addEventListener('message', on);
    ws.send(JSON.stringify({ id: my, method: m, params: p }));
  });
  await send('Runtime.enable');
  const ev = async expr => (await send('Runtime.evaluate', {
    expression: expr, returnByValue: true, awaitPromise: true,
  })).result.value;

  const urls = await ev(`(() => {
    const seen = new Set();
    for (const e of performance.getEntriesByType('resource')) {
      const n = e.name;
      const m = n.match(/^(https:\\/\\/[^?]*tripo-studio\\/[\\d]{8}\\/[0-9a-f-]{36}\\/)studio_mesh\\.webp(\\?.*)$/);
      if (m) seen.add(m[1] + 'tripo_pbr_model_' + m[1].split('/').slice(-2, -1)[0] + '_meshopt.glb' + m[2]);
    }
    return [...seen];
  })()`);

  console.log(JSON.stringify({ found: urls.length, urls: urls.map(u => u.split('?')[0]) }, null, 1));
  if (!urls.length) { ws.close(); return; }
  const fs = require('fs');
  const out = process.argv[2] || 'asset';
  urls.forEach((u, i) => fs.writeFileSync(
    `C:\\Users\\pc\\gta-web\\models_raw\\${out}${i}.url`, u));
  ws.close();
}
main().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });
