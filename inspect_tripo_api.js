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
  await send('Network.enable');

  // Intercept network requests or check sessionStorage / localStorage / window.__NUXT__
  const data = await send('Runtime.evaluate', {
    expression: `(() => {
      // Check Nuxt state or Vue app state
      const nuxt = window.__NUXT__ || {};
      const storage = { ...localStorage };
      const session = { ...sessionStorage };

      // Look for model object or draft list
      return {
        keys: Object.keys(storage),
        nuxtKeys: Object.keys(nuxt),
        token: localStorage.getItem('token') || localStorage.getItem('access_token') || localStorage.getItem('auth_token') || localStorage.getItem('tripo_token')
      };
    })()`,
    returnByValue: true
  });
  console.log('App state info:', JSON.stringify(data.result.value, null, 2));

  // Let's also find all auth tokens or api requests
  const apiInfo = await send('Runtime.evaluate', {
    expression: `(async () => {
      // Try calling Tripo internal API using cookies/storage
      const res = await fetch('https://api.tripo3d.ai/v2/openapi/task/my_draft?page=1&limit=20', {
        headers: { 'Content-Type': 'application/json' }
      }).catch(e => ({ error: e.message }));

      let json = null;
      if (res && res.json) {
        json = await res.json().catch(e => ({ error: e.message }));
      }
      return { status: res.status, json };
    })()`,
    awaitPromise: true,
    returnByValue: true
  });
  console.log('API test:', JSON.stringify(apiInfo.result.value, null, 2));

  ws.close();
})().catch(console.error);
