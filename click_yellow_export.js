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

  // Find the yellow button with crown icon that says "Export" at bottom right of dialog
  const btn = await send('Runtime.evaluate', {
    expression: `(() => {
      const allBtns = [...document.querySelectorAll('button')];
      const exportBtn = allBtns.find(b => {
        const text = (b.innerText || '').trim();
        const r = b.getBoundingClientRect();
        return text.includes('Export') && r.top > 850 && r.top < 950 && r.left > 550 && r.left < 700;
      });
      if (!exportBtn) {
        // Fallback: look for button inside dialog
        const dialog = document.querySelector('div[class*="dialog"], div[class*="modal"]') || document.body;
        const b = [...dialog.querySelectorAll('button')].find(x => (x.innerText || '').includes('Export') && x.className.includes('yellow'));
        if (b) {
          const r = b.getBoundingClientRect();
          return { found: true, left: r.left, top: r.top, width: r.width, height: r.height, text: b.innerText };
        }
        return { found: false, all: allBtns.map(x => ({ text: x.innerText, r: x.getBoundingClientRect() })) };
      }
      const r = exportBtn.getBoundingClientRect();
      return { found: true, left: r.left, top: r.top, width: r.width, height: r.height, text: exportBtn.innerText };
    })()`,
    returnByValue: true
  });
  console.log('Yellow Export button info:', JSON.stringify(btn.result.value, null, 2));

  // The coordinates from screenshot dl/tripo_export_submitted.png show the yellow "Export" button is at x ≈ 641, y ≈ 890!
  const targetX = 641;
  const targetY = 890;
  console.log(`Clicking exact yellow Export button at (${targetX}, ${targetY})...`);
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: targetX, y: targetY, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: targetX, y: targetY, button: 'left', clickCount: 1 });

  await new Promise(r => setTimeout(r, 4000));

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_after_yellow_export.png', Buffer.from(shot.data, 'base64'));

  ws.close();
})().catch(console.error);
