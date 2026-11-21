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
    expression: `(async () => {
      try {
        const r = await window.fetch('https://api.tripo3d.ai/v2/studio/task/f53e4c07-4252-4abc-9471-fea6380cdd02');
        const text = await r.text();
        return { status: r.status, text };
      } catch (e) {
        return { err: e.message };
      }
    })()`,
    awaitPromise: true,
    returnByValue: true
  });
  console.log('Result:', JSON.stringify(res.result.value, null, 2));
  ws.close();
})().catch(err => console.error('Caught:', err));
