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

  const targets = await send('Runtime.evaluate', {
    expression: `(() => {
      return [...document.querySelectorAll('*')].filter(el => {
        const text = (el.innerText || '').trim();
        return text === '使用邮箱登录' || text === '使用密码登录';
      }).map(el => {
        const r = el.getBoundingClientRect();
        return { tag: el.tagName, text: el.innerText.trim(), x: r.x + r.width/2, y: r.y + r.height/2, w: r.width, h: r.height };
      });
    })()`,
    returnByValue: true
  });
  console.log('targets:', JSON.stringify(targets.result.value, null, 2));

  const t = targets.result.value.find(x => x.text === '使用邮箱登录' && x.w > 50);
  if (t) {
    console.log('clicking at', t.x, t.y);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: t.x, y: t.y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: t.x, y: t.y, button: 'left', clickCount: 1 });
  }

  await new Promise(r => setTimeout(r, 2000));
  await send('Page.enable');
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  require('fs').writeFileSync('dl/tripo_signup_debug.png', Buffer.from(shot.data, 'base64'));

  ws.close();
})().catch(console.error);