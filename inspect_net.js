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
  await send('Network.enable');

  const pending = [];
  ws.onmessage = ev => {
    const msg = JSON.parse(ev.data);
    if (msg.method === 'Network.responseReceived') {
      const { url, status, statusText } = msg.params.response;
      if (/api|auth|login|code|tripo/.test(url)) {
        pending.push({ url, status, statusText, requestId: msg.params.requestId });
      }
    }
  };

  // click the button again
  await send('Runtime.evaluate', {
    expression: `(() => {
      const btns = [...document.querySelectorAll('button')].filter(b => (b.innerText || '').includes('发送验证码'));
      if (btns[0]) btns[0].click();
    })()`
  });

  await new Promise(r => setTimeout(r, 4000));
  console.log('responses:', JSON.stringify(pending, null, 2));

  for (const p of pending) {
    try {
      const body = await send('Network.getResponseBody', { requestId: p.requestId });
      console.log('BODY for', p.url, ':', body.body.slice(0, 300));
    } catch {}
  }

  ws.close();
})().catch(console.error);