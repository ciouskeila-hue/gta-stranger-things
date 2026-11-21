const PORT = 9336;
(async () => {
  const list = await (await fetch('http://127.0.0.1:' + PORT + '/json/list')).json();
  const page = list.find(t => t.type === 'page' && /rigging/.test(t.url));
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
  const val = await send('Runtime.evaluate', {
    expression: "(() => {\n  const inputs = [...document.querySelectorAll('input')].map(i => ({\n    placeholder: i.placeholder,\n    value: i.value,\n    type: i.type,\n    rect: i.getBoundingClientRect()\n  }));\n  return inputs;\n})()",
    returnByValue: true
  });
  console.log('Inputs:', JSON.stringify(val.result.value, null, 2));
  ws.close();
})().catch(console.error);
