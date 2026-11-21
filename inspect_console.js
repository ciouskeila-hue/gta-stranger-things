const PORT = 9336;

(async () => {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find(t => t.type === 'page' && /tripo3d/.test(t.url));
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
  await send('Log.enable');
  await send('Runtime.enable');

  const logs = [];
  ws.onmessage = ev => {
    const msg = JSON.parse(ev.data);
    if (msg.method === 'Runtime.consoleAPICalled') {
      logs.push({ type: msg.params.type, args: msg.params.args.map(a => a.value) });
    }
    if (msg.method === 'Log.entryAdded') {
      logs.push({ log: msg.params.entry });
    }
  };

  // click the button again
  await send('Runtime.evaluate', {
    expression: `(() => {
      const btns = [...document.querySelectorAll('button')].filter(b => (b.innerText || '').includes('发送验证码'));
      if (btns[0]) btns[0].click();
    })()`
  });

  await new Promise(r => setTimeout(r, 2000));
  console.log('logs:', JSON.stringify(logs.slice(-10), null, 2));

  ws.close();
})().catch(console.error);