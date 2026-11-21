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

  console.log('Navigating directly to model page https://studio.tripo3d.ai/3d-model/f53e4c07-4252-4abc-9471-fea6380cdd02 ...');
  await send('Page.navigate', { url: 'https://studio.tripo3d.ai/3d-model/f53e4c07-4252-4abc-9471-fea6380cdd02' });
  await new Promise(r => setTimeout(r, 4000));

  // Find Export button
  const exportBtnInfo = await send('Runtime.evaluate', {
    expression: `(() => {
      const btn = [...document.querySelectorAll('button')].find(b => (b.innerText || '').includes('Export'));
      if (!btn) return { found: false };
      const r = btn.getBoundingClientRect();
      return {
        found: true,
        text: btn.innerText,
        rect: { left: r.left, top: r.top, width: r.width, height: r.height }
      };
    })()`,
    returnByValue: true
  });
  console.log('Export button:', JSON.stringify(exportBtnInfo.result.value, null, 2));

  // Click Export button
  await send('Runtime.evaluate', {
    expression: `(() => {
      const btn = [...document.querySelectorAll('button')].find(b => (b.innerText || '').includes('Export'));
      if (btn) btn.click();
    })()`
  });

  await new Promise(r => setTimeout(r, 2000));

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_export_dialog.png', Buffer.from(shot.data, 'base64'));

  // Inspect export modal
  const modalInfo = await send('Runtime.evaluate', {
    expression: `(() => {
      const modal = document.querySelector('div[role="dialog"], div[class*="modal"]') || document.body;
      return {
        text: modal.innerText.slice(0, 500),
        buttons: [...document.querySelectorAll('button')].map(b => b.innerText.trim()).filter(Boolean)
      };
    })()`,
    returnByValue: true
  });
  console.log('Modal info:', JSON.stringify(modalInfo.result.value, null, 2));

  ws.close();
})().catch(console.error);
