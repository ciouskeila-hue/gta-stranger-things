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

  const els = await send('Runtime.evaluate', {
    expression: `(() => {
      return [...document.querySelectorAll('*')].filter(el => {
        return (el.innerText || '').trim() === '发送验证码';
      }).map(el => {
        const r = el.getBoundingClientRect();
        return { tag: el.tagName, text: el.innerText.trim(), x: r.x + r.width/2, y: r.y + r.height/2, w: r.width, h: r.height };
      });
    })()`,
    returnByValue: true
  });
  console.log('elements with 发送验证码:', JSON.stringify(els.result.value, null, 2));

  const target = (els.result.value || []).find(e => e.w > 50) || (els.result.value || [])[0];
  if (target) {
    console.log('clicking at', target.x, target.y);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: target.x, y: target.y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: target.x, y: target.y, button: 'left', clickCount: 1 });
  }

  await new Promise(r => setTimeout(r, 4000));
  await send('Page.enable');
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  require('fs').writeFileSync('dl/tripo_signup_debug.png', Buffer.from(shot.data, 'base64'));

  ws.close();
})().catch(console.error);