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
      const app = document.querySelector('#__nuxt') || document.querySelector('#app') || document.body;
      const vue = app.__vue_app__;
      const pinia = vue.config.globalProperties.$pinia;

      // Check all store states for model URLs or tasks
      const report = {};
      for (const [name, s] of pinia._s.entries()) {
        const str = JSON.stringify(s.$state);
        if (str.includes('http') || str.includes('f53e4c07') || str.includes('task')) {
          report[name] = s.$state;
        }
      }
      return report;
    })()`,
    returnByValue: true
  });

  fs.writeFileSync('C:\\Users\\pc\\gta-web\\dl\\logged_in_stores.json', JSON.stringify(res.result.value, null, 2));
  console.log('Stores saved. Size:', JSON.stringify(res.result.value).length);
  ws.close();
})().catch(console.error);
