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
  await send('Page.enable');

  // Let's inspect both Retopology button and Export button
  const info = await send('Runtime.evaluate', {
    expression: `(() => {
      const retopoBtn = [...document.querySelectorAll('button')].find(b => (b.innerText || '').includes('Retopology'));
      const exportBtn = [...document.querySelectorAll('button')].find(b => (b.innerText || '').includes('Export'));
      const rigBtn = [...document.querySelectorAll('*')].find(b => (b.innerText || '').trim() === 'Rig');

      return {
        retopo: retopoBtn ? { text: retopoBtn.innerText, rect: retopoBtn.getBoundingClientRect() } : null,
        export: exportBtn ? { text: exportBtn.innerText, rect: exportBtn.getBoundingClientRect() } : null,
        rig: rigBtn ? { text: rigBtn.innerText, rect: rigBtn.getBoundingClientRect() } : null
      };
    })()`,
    returnByValue: true
  });
  console.log('Button details:', JSON.stringify(info.result.value, null, 2));

  // Click Retopology button with real mouse events
  const r = info.result.value.retopo.rect;
  const cx = r.left + r.width / 2;
  const cy = r.top + r.height / 2;
  console.log(`Clicking Retopology at (${cx}, ${cy})...`);
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: cx, y: cy, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: cx, y: cy, button: 'left', clickCount: 1 });

  await new Promise(r => setTimeout(r, 4000));

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_retopo_clicked_mouse.png', Buffer.from(shot.data, 'base64'));

  const alerts = await send('Runtime.evaluate', {
    expression: `(() => {
      const toasts = [...document.querySelectorAll('div[class*="toast"], div[class*="notification"], div[class*="message"], div[role="alert"]')].map(t => t.innerText);
      return {
        toasts,
        text: document.body.innerText.slice(0, 300)
      };
    })()`,
    returnByValue: true
  });
  console.log('Alerts/Toasts:', JSON.stringify(alerts.result.value, null, 2));

  ws.close();
})().catch(console.error);
