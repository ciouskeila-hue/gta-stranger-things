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

  // 1. Click bottom purple Export button (613, 960)
  console.log('Clicking bottom purple Export button...');
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 613, y: 960, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 613, y: 960, button: 'left', clickCount: 1 });
  await new Promise(r => setTimeout(r, 1200));

  // 2. Inspect modal elements directly
  const modalInfo = await send('Runtime.evaluate', {
    expression: `(() => {
      const btns = [...document.querySelectorAll('button')].map(b => {
        const r = b.getBoundingClientRect();
        return {
          text: (b.innerText || '').trim(),
          left: r.left,
          top: r.top,
          width: r.width,
          height: r.height,
          className: b.className
        };
      }).filter(b => b.text.includes('Export') && b.width > 50);
      return btns;
    })()`,
    returnByValue: true
  });
  console.log('Modal export buttons:', JSON.stringify(modalInfo.result.value, null, 2));

  // Click the yellow Export button in modal directly by finding its DOM element and calling .click()
  const clicked = await send('Runtime.evaluate', {
    expression: `(() => {
      // Find yellow export button inside dialog
      const btn = [...document.querySelectorAll('button')].find(b => {
        const t = (b.innerText || '').trim();
        const r = b.getBoundingClientRect();
        return t.includes('Export') && r.top < 940 && r.left < 1000 && r.width > 50;
      });
      if (btn) {
        btn.click();
        return { success: true, text: btn.innerText, r: btn.getBoundingClientRect() };
      }
      return { success: false };
    })()`,
    returnByValue: true
  });
  console.log('Direct DOM click result:', JSON.stringify(clicked.result.value, null, 2));

  await new Promise(r => setTimeout(r, 6000));

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_after_modal_click.png', Buffer.from(shot.data, 'base64'));

  ws.close();
})().catch(console.error);
