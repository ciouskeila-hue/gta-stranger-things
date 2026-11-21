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

  // Monitor network traffic
  const responses = [];
  ws.addEventListener('message', ev => {
    const msg = JSON.parse(ev.data);
    if (msg.method === 'Network.responseReceived') {
      const url = msg.params.response.url;
      if (url.includes('.glb') || url.includes('/task/') || url.includes('/model/') || url.includes('/draft')) {
        responses.push({ url, mime: msg.params.response.mimeType });
      }
    }
  });

  console.log('Navigating to workspace generate to capture API and GLB URLs...');
  await send('Page.navigate', { url: 'https://studio.tripo3d.ai/workspace/generate/f53e4c07-4252-4abc-9471-fea6380cdd02' });
  await new Promise(r => setTimeout(r, 6000));

  console.log('Captured network responses:', JSON.stringify(responses, null, 2));

  ws.close();
})().catch(console.error);
