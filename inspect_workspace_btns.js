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

  console.log('Navigating to workspace generate with task id f53e4c07-4252-4abc-9471-fea6380cdd02 ...');
  await send('Page.navigate', { url: 'https://studio.tripo3d.ai/workspace/generate/f53e4c07-4252-4abc-9471-fea6380cdd02' });
  await new Promise(r => setTimeout(r, 5000));

  // Find all buttons on the workspace page, especially Export and Rig
  const btns = await send('Runtime.evaluate', {
    expression: `(() => {
      return [...document.querySelectorAll('button')].map(b => {
        const r = b.getBoundingClientRect();
        return {
          text: b.innerText.trim(),
          aria: b.getAttribute('aria-label'),
          rect: { left: Math.round(r.left), top: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) }
        };
      }).filter(b => b.rect.width > 0);
    })()`,
    returnByValue: true
  });
  console.log('Workspace buttons:', JSON.stringify(btns.result.value, null, 2));

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_workspace_btns.png', Buffer.from(shot.data, 'base64'));

  ws.close();
})().catch(console.error);
