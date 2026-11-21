const fs = require('fs');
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
      if (msg.id === my) { ws.removeEventListener('message', h); msg.error ? rej(msg.error) : res(msg.result); }
    };
    ws.addEventListener('message', h);
    ws.send(JSON.stringify({id: my, method: m, params: p}));
  });
  await send('Runtime.enable');
  await send('Page.enable');

  // Coordinates of the 3 dots button on Mike's card: around x: 312, y: 350
  console.log('Clicking 3 dots button at 312, 350...');
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 312, y: 350, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 312, y: 350, button: 'left', clickCount: 1 });

  await new Promise(r => setTimeout(r, 1500));

  const menuItems = await send('Runtime.evaluate', {
    expression: `(() => {
      const items = [...document.querySelectorAll('div, button, a, li')].filter(el => {
        const r = el.getBoundingClientRect();
        return r.width > 50 && r.height > 15 && r.left > 150 && r.left < 450 && r.top > 250 && r.top < 600;
      }).map(el => {
        const r = el.getBoundingClientRect();
        return {
          text: (el.innerText || '').trim(),
          x: r.left + r.width/2,
          y: r.top + r.height/2
        };
      }).filter(i => i.text.length > 0 && i.text.length < 30);
      return items;
    })()`,
    returnByValue: true
  });
  console.log('Menu items:', JSON.stringify(menuItems.result.value, null, 2));

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_card_menu.png', Buffer.from(shot.data, 'base64'));

  ws.close();
})().catch(console.error);
