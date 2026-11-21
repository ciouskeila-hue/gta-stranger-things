const PORT = 9336;
const fs = require('fs');

(async () => {
  const list = await (await fetch('http://127.0.0.1:' + PORT + '/json/list')).json();
  const page = list.find(t => t.type === 'page' && /tripo3d/.test(t.url));
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise(r => ws.onopen = r);
  let id = 0;
  const send = (m, p={}) => new Promise((res, rej) => {
    const my = ++id;
    const h = ev => {
      const msg = JSON.parse(ev.data);
      if (msg.id === my) { ws.removeEventListener('message', h); msg.error ? rej(msg.error) : res(msg.result); }
    };
    ws.addEventListener('message', h);
    ws.send(JSON.stringify({id: my, method: m, params: p}));
  });
  await send('Runtime.enable');

  const res = await send('Runtime.evaluate', {
    expression: `(() => {
      const links = [];
      const scripts = [];
      // Search performance entries for glb/gltf/model/mesh/blob/s3 urls
      performance.getEntriesByType('resource').forEach(r => {
        if (/glb|gltf|fbx|tripo|model|mesh|s3|storage|download/i.test(r.name)) {
          links.push({ name: r.name, initiatorType: r.initiatorType });
        }
      });
      // Search in window / pinia / vue store
      const keys = Object.keys(window).filter(k => /tripo|model|store|app|pinia|nuxt/i.test(k));
      return { links, keys };
    })()`,
    returnByValue: true
  });

  fs.writeFileSync('C:\\Users\\pc\\gta-web\\dl\\network_models.json', JSON.stringify(res.result.value, null, 2));
  console.log('Network entries count:', res.result.value.links.length);
  res.result.value.links.slice(0, 20).forEach(l => console.log('  ->', l.name.slice(0, 120)));

  ws.close();
})().catch(console.error);
