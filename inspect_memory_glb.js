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

  const res = await send('Runtime.evaluate', {
    expression: `(() => {
      // Find Three.js scenes, meshes, or loaders
      const allObjects = [];
      function search(obj, path, depth) {
        if (!obj || depth > 4) return;
        try {
          for (const k of Object.keys(obj)) {
            if (typeof obj[k] === 'string' && (obj[k].includes('.glb') || obj[k].includes('.gltf') || obj[k].includes('1b252d22') || obj[k].includes('f53e4c07'))) {
              allObjects.push({ path: path + '.' + k, val: obj[k] });
            }
          }
        } catch(e) {}
      }

      // Check window properties
      for (const k in window) {
        if (k.startsWith('__') || k.includes('nuxt') || k.includes('pinia') || k.includes('store') || k.includes('model') || k.includes('engine') || k.includes('viewer')) {
          search(window[k], k, 0);
        }
      }

      // Check Pinia stores if present
      if (window.__PINIA__) {
        search(window.__PINIA__, 'pinia', 0);
      }

      return {
        matched: allObjects,
        windowKeys: Object.keys(window).filter(k => k.startsWith('__'))
      };
    })()`,
    returnByValue: true
  });

  console.log('Search in JS memory:', JSON.stringify(res.result.value, null, 2));

  ws.close();
})().catch(console.error);
