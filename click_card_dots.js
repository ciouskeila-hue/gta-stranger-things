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
  await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: 'C:\\Users\\pc\\gta-web\\dl' });

  // On the card (11-19 23:00) at top-right, the three-dots '...' is at (x: 1878, y: 256)
  console.log('Clicking three dots on card at (1878, 256)...');
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 1878, y: 256, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 1878, y: 256, button: 'left', clickCount: 1 });

  await new Promise(r => setTimeout(r, 1500));

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_card_menu.png', Buffer.from(shot.data, 'base64'));

  // Inspect any menu items
  const menuInfo = await send('Runtime.evaluate', {
    expression: `(() => {
      const items = [...document.querySelectorAll('div, li, button, span')].map(el => {
        const r = el.getBoundingClientRect();
        return {
          text: (el.innerText || '').trim(),
          tag: el.tagName,
          left: Math.round(r.left),
          top: Math.round(r.top),
          width: Math.round(r.width),
          height: Math.round(r.height)
        };
      }).filter(el => el.left > 1650 && el.top > 150 && el.top < 600 && el.height > 15 && el.height < 50 && el.text.length > 0 && el.text.length < 30);

      return items;
    })()`,
    returnByValue: true
  });
  console.log('Menu items detected:', JSON.stringify(menuInfo.result.value, null, 2));

  // If there is an Export or Download item, click it
  const exportItem = menuInfo.result.value.find(i => /export|download/i.test(i.text));
  if (exportItem) {
    const cx = exportItem.left + exportItem.width / 2;
    const cy = exportItem.top + exportItem.height / 2;
    console.log(`Clicking ${exportItem.text} at (${cx}, ${cy})...`);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: cx, y: cy, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: cx, y: cy, button: 'left', clickCount: 1 });
    await new Promise(r => setTimeout(r, 4000));
  }

  ws.close();
})().catch(console.error);
