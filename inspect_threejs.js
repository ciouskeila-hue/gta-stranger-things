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
      // Find Three.js scene or GLTF object in window
      let scene = null;
      const allProps = [];
      for (const k in window) {
        try {
          if (window[k] && typeof window[k] === 'object') {
            if (window[k].scene || window[k].isScene || window[k].children) {
              allProps.push(k);
            }
          }
        } catch(e) {}
      }
      // Check Pinia stores
      let storeInfo = null;
      if (window.__PINIA__) {
        storeInfo = Object.keys(window.__PINIA__.state.value);
      }
      return { allProps, storeInfo };
    })()`,
    returnByValue: true
  });
  console.log('Result:', JSON.stringify(res.result.value, null, 2));
  ws.close();
})().catch(console.error);
