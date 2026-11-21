const PORT = 9336;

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
      const app = document.querySelector('#__nuxt') || document.querySelector('#app') || document.body;
      const vue = app.__vue_app__;
      const pinia = vue.config.globalProperties.$pinia;

      const results = {};
      for (const [name, s] of pinia._s.entries()) {
        try {
          const raw = s.$state;
          const serialized = JSON.stringify(raw);
          if (serialized && serialized.length > 2) {
            results[name] = raw;
          }
        } catch(e) {}
      }
      return results;
    })()`,
    returnByValue: true
  });

  const stores = res.result.value || {};
  console.log('Stores with data:', Object.keys(stores));
  for (const k of Object.keys(stores)) {
    const s = JSON.stringify(stores[k]);
    console.log(`  ${k}: length ${s.length}, keys: ${Object.keys(stores[k]).join(', ')}`);
  }
  ws.close();
})().catch(console.error);
