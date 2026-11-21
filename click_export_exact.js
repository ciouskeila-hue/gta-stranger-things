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

  const exportBtnInfo = await send('Runtime.evaluate', {
    expression: `(() => {
      const btn = [...document.querySelectorAll('button')].find(b => (b.innerText || '').includes('Export'));
      if (!btn) return { found: false };
      const r = btn.getBoundingClientRect();
      return {
        found: true,
        left: r.left,
        top: r.top,
        width: r.width,
        height: r.height,
        text: btn.innerText
      };
    })()`,
    returnByValue: true
  });
  console.log('Export button:', JSON.stringify(exportBtnInfo.result.value, null, 2));

  // Click Export button
  const cx = exportBtnInfo.result.value.left + exportBtnInfo.result.value.width / 2;
  const cy = exportBtnInfo.result.value.top + exportBtnInfo.result.value.height / 2;
  console.log(`Clicking Export at (${cx}, ${cy})...`);
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: cx, y: cy, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: cx, y: cy, button: 'left', clickCount: 1 });

  await new Promise(r => setTimeout(r, 2000));

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_export_modal_open.png', Buffer.from(shot.data, 'base64'));

  const modal = await send('Runtime.evaluate', {
    expression: `(() => {
      const dialog = document.querySelector('div[role="dialog"], div[class*="modal"]') || document.body;
      return {
        dialogText: dialog.innerText.slice(0, 500),
        buttons: [...document.querySelectorAll('button')].map(b => {
          const r = b.getBoundingClientRect();
          return {
            text: b.innerText.trim(),
            rect: { left: r.left, top: r.top, width: r.width, height: r.height }
          };
        }).filter(b => b.rect.top > 200 && b.rect.top < 800)
      };
    })()`,
    returnByValue: true
  });
  console.log('Export modal details:', JSON.stringify(modal.result.value, null, 2));

  ws.close();
})().catch(console.error);
