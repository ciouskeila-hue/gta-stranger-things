const fs = require('fs');
(async () => {
  const PORT = 9336;
  const list = await (await fetch('http://127.0.0.1:' + PORT + '/json/list')).json();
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

  // Find the exact yellow button inside the Export modal
  const btnInfo = await send('Runtime.evaluate', {
    expression: `(() => {
      const btns = [...document.querySelectorAll('button')].map(b => {
        const r = b.getBoundingClientRect();
        return {
          text: b.innerText.trim(),
          x: r.left + r.width / 2,
          y: r.top + r.height / 2,
          w: r.width,
          h: r.height,
          className: b.className
        };
      }).filter(b => b.text.includes('Export'));
      return btns;
    })()`,
    returnByValue: true
  });
  console.log('Export buttons found:', JSON.stringify(btnInfo.result.value, null, 2));

  // The modal's yellow button
  const modalExportBtn = btnInfo.result.value.find(b => b.y < 900 && b.w > 100);
  if (modalExportBtn) {
    console.log(`Clicking modal export button at ${modalExportBtn.x}, ${modalExportBtn.y}...`);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: modalExportBtn.x, y: modalExportBtn.y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: modalExportBtn.x, y: modalExportBtn.y, button: 'left', clickCount: 1 });
  }

  // Wait 6 seconds for download to trigger
  await new Promise(r => setTimeout(r, 6000));

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_after_modal_export.png', Buffer.from(shot.data, 'base64'));

  ws.close();
})().catch(console.error);
