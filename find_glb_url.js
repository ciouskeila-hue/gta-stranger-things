const fs = require('fs');
(async () => {
  const PORT = 9336;
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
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
  await send('Page.enable');

  const glbUrls = await send('Runtime.evaluate', {
    expression: `(() => {
      const res = [];
      // 1. Check performance entries
      const entries = performance.getEntriesByType('resource');
      for (const e of entries) {
        if (e.name.includes('.glb') || e.name.includes('.gltf') || e.name.includes('mesh') || e.name.includes('model')) {
          res.push({ type: 'perf', name: e.name });
        }
      }

      // 2. Search __NUXT__ or window
      const str = JSON.stringify(window.__NUXT__ || {});
      const matches = str.match(/https?:[^"'\s]+\.glb[^"'\s]*/g) || [];
      for (const m of matches) {
        res.push({ type: 'nuxt', url: m });
      }

      // Also search for task id urls in nuxt data
      const idMatches = str.match(/https?:[^"'\s]+1b252d22[^"'\s]*/g) || [];
      for (const m of idMatches) {
        res.push({ type: 'id_match', url: m });
      }

      return res;
    })()`,
    returnByValue: true
  });

  console.log('Found model URLs:', JSON.stringify(glbUrls.result.value, null, 2));
  fs.writeFileSync('dl/tripo_model_urls.json', JSON.stringify(glbUrls.result.value, null, 2));

  ws.close();
})().catch(console.error);
