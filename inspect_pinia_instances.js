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
      const allStores = {};
      for (const [name, store] of pinia._s.entries()) {
        const stateKeys = Object.keys(store.$state || {});
        allStores[name] = stateKeys;
      }
      return allStores;
    })()`,
    returnByValue: true
  });
  console.log(JSON.stringify(res.result.value, null, 2));
  ws.close();
})().catch(console.error);
