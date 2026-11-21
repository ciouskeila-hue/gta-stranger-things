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

  // 1. Click bottom purple Export button
  console.log('Clicking bottom purple Export button at (613, 960)...');
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 613, y: 960, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 613, y: 960, button: 'left', clickCount: 1 });

  await new Promise(r => setTimeout(r, 1500));

  // 2. Find Export button inside dialog
  const dialogBtn = await send('Runtime.evaluate', {
    expression: `(() => {
      const btns = [...document.querySelectorAll('button')].map(b => {
        const r = b.getBoundingClientRect();
        return {
          text: (b.innerText || '').trim(),
          left: Math.round(r.left),
          top: Math.round(r.top),
          width: Math.round(r.width),
          height: Math.round(r.height),
          className: b.className
        };
      }).filter(b => b.text.includes('Export') && b.top < 940 && b.width > 50);
      return btns;
    })()`,
    returnByValue: true
  });
  console.log('Dialog Export button:', JSON.stringify(dialogBtn.result.value, null, 2));

  if (dialogBtn.result.value.length > 0) {
    const b = dialogBtn.result.value[0];
    const cx = b.left + b.width / 2;
    const cy = b.top + b.height / 2;
    console.log(`Clicking modal Export button at (${cx}, ${cy})...`);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: cx, y: cy, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: cx, y: cy, button: 'left', clickCount: 1 });
  }

  await new Promise(r => setTimeout(r, 5000));

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_export_submitted.png', Buffer.from(shot.data, 'base64'));

  ws.close();
})().catch(console.error);
