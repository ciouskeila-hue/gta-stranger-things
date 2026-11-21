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
      const r = pinia.state.value['feature-workspace-rigging'];
      const e = pinia.state.value['export-store'];
      const w = pinia.state.value['feature-workspace'];
      return { rigging: r, export: e, workspace: w };
    })()`,
    returnByValue: true
  });
  fs.writeFileSync('C:\\Users\\pc\\gta-web\\dl\\pinia_rigging_export.json', JSON.stringify(res.result.value, null, 2));
  console.log('Saved pinia stores!');
  ws.close();
})().catch(console.error);
