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
  await send('Runtime.enable');

  // click 注册/登录
  const res = await send('Runtime.evaluate', {
    expression: `(() => {
      const btns = [...document.querySelectorAll('button, a')].filter(b => (b.innerText || '').includes('注册/登录'));
      if (btns[0]) { btns[0].click(); return 'clicked login button'; }
      return 'no login button';
    })()`,
    returnByValue: true
  });
  console.log(res.result.value);

  await new Promise(r => setTimeout(r, 2000));
  await send('Page.enable');
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  require('fs').writeFileSync('dl/tripo_login_modal.png', Buffer.from(shot.data, 'base64'));
  console.log('saved dl/tripo_login_modal.png');

  ws.close();
})().catch(console.error);