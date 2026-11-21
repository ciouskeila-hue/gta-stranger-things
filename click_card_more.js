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

  // 1. Switch back to Assets tab (x: 1714, y: 88)
  console.log('Switching to Assets tab at (1714, 88)...');
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 1714, y: 88, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 1714, y: 88, button: 'left', clickCount: 1 });
  await new Promise(r => setTimeout(r, 1000));

  // 2. Click the more button at (1873, 247)
  console.log('Clicking more-horizontal button at (1873, 247)...');
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 1873, y: 247, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 1873, y: 247, button: 'left', clickCount: 1 });
  await new Promise(r => setTimeout(r, 1500));

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_more_clicked.png', Buffer.from(shot.data, 'base64'));

  // 3. Inspect whatever popups or menus opened anywhere on the document
  const popups = await send('Runtime.evaluate', {
    expression: `(() => {
      return [...document.querySelectorAll('div, li, button, span, a')].map(el => {
        const r = el.getBoundingClientRect();
        return {
          text: (el.innerText || '').trim(),
          tag: el.tagName,
          left: Math.round(r.left),
          top: Math.round(r.top),
          width: Math.round(r.width),
          height: Math.round(r.height),
          className: el.className
        };
      }).filter(el => el.left > 1500 && el.top > 100 && el.width > 30 && el.height > 15 && el.text.length > 0 && el.text.length < 50 && !el.text.includes('11-19'));
    })()`,
    returnByValue: true
  });
  console.log('Detected popup items:', JSON.stringify(popups.result.value, null, 2));

  // If there's an export/download item, click it immediately!
  const dlItem = popups.result.value.find(p => /export|download|glb|fbx/i.test(p.text));
  if (dlItem) {
    const cx = dlItem.left + dlItem.width / 2;
    const cy = dlItem.top + dlItem.height / 2;
    console.log(`Clicking download/export item "${dlItem.text}" at (${cx}, ${cy})...`);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: cx, y: cy, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: cx, y: cy, button: 'left', clickCount: 1 });
    await new Promise(r => setTimeout(r, 4000));
  }

  ws.close();
})().catch(console.error);
