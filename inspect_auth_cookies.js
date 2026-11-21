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
  await send('Network.enable');

  const cookies = await send('Network.getCookies');
  console.log('Cookies count:', cookies.cookies.length);
  cookies.cookies.forEach(c => console.log(' ', c.name, '=', c.value.slice(0, 30)));

  const ls = await send('Runtime.evaluate', {
    expression: `(() => {
      const out = {};
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        out[k] = localStorage.getItem(k).slice(0, 50);
      }
      return out;
    })()`,
    returnByValue: true
  });
  console.log('localStorage keys:', Object.keys(ls.result.value));

  ws.close();
})().catch(console.error);
