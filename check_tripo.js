const PORT = 9336;
(async () => {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find(t => t.type === 'page' && /tripo3d/.test(t.url)) || list.find(t => t.type === 'page');
  if (!page) { console.log('no page'); return; }
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise(r => ws.onopen = r);
  let id = 0;
  const send = (m, p={}) => new Promise((res, rej) => {
    const my = ++id;
    const h = ev => {
      const msg = JSON.parse(ev.data);
      if (msg.id === my) {
        ws.removeEventListener('message', h);
        msg.error ? rej(msg.error) : res(msg.result);
      }
    };
    ws.addEventListener('message', h);
    ws.send(JSON.stringify({id: my, method: m, params: p}));
  });
  await send('Runtime.enable');
  const r = await send('Runtime.evaluate', {
    expression: `(() => {
      const buttons = [...document.querySelectorAll('button, a')].map(b => (b.innerText || '').trim()).filter(Boolean);
      return {
        url: location.href,
        title: document.title,
        body: document.body.innerText.replace(/\\s+/g, ' ').slice(0, 300),
        buttons: buttons.slice(0, 20)
      };
    })()`,
    returnByValue: true
  });
  console.log(JSON.stringify(r.result.value, null, 2));
  ws.close();
})().catch(console.error);