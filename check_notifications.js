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

  const bell = await send('Runtime.evaluate', {
    expression: `(() => {
      const el = [...document.querySelectorAll('*')].find(e => (e.innerText || '').trim() === '8');
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { text: el.innerText, left: r.left, top: r.top, width: r.width, height: r.height };
    })()`,
    returnByValue: true
  });
  console.log('Bell badge:', JSON.stringify(bell.result.value, null, 2));

  if (bell.result.value) {
    const cx = bell.result.value.left + bell.result.value.width / 2;
    const cy = bell.result.value.top + bell.result.value.height / 2;
    console.log(`Clicking bell at (${cx}, ${cy})...`);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: cx, y: cy, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: cx, y: cy, button: 'left', clickCount: 1 });
    await new Promise(r => setTimeout(r, 2000));
  }

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_notifications.png', Buffer.from(shot.data, 'base64'));

  const items = await send('Runtime.evaluate', {
    expression: `(() => {
      return [...document.querySelectorAll('div, li, p, a, button')].map(e => {
        const r = e.getBoundingClientRect();
        return {
          text: (e.innerText || '').trim(),
          tag: e.tagName,
          left: Math.round(r.left),
          top: Math.round(r.top),
          width: Math.round(r.width),
          height: Math.round(r.height)
        };
      }).filter(e => e.left > 1400 && e.top > 50 && e.top < 700 && e.text.length > 5 && e.text.length < 80);
    })()`,
    returnByValue: true
  });
  console.log('Notification items:', JSON.stringify(items.result.value.slice(0, 15), null, 2));

  ws.close();
})().catch(console.error);
