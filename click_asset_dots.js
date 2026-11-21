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

  console.log('Clicking the three-dots button on the first card (left: 12, top: 254)...');
  // From the screenshot, the three-dots circle button is near top-right of the first card: x ≈ 250, y ≈ 290
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 250, y: 290, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 250, y: 290, button: 'left', clickCount: 1 });

  await new Promise(r => setTimeout(r, 2000));

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_dots_clicked.png', Buffer.from(shot.data, 'base64'));

  const menu = await send('Runtime.evaluate', {
    expression: `(() => {
      const popups = [...document.querySelectorAll('div[role="menu"], div[class*="menu"], div[class*="dropdown"], div[class*="popover"]')];
      return {
        popupsText: popups.map(p => p.innerText),
        allVisibleItems: [...document.querySelectorAll('li, div[role="menuitem"]')].map(el => el.innerText.trim()).filter(Boolean)
      };
    })()`,
    returnByValue: true
  });
  console.log('Menu items:', JSON.stringify(menu.result.value, null, 2));

  ws.close();
})().catch(console.error);
