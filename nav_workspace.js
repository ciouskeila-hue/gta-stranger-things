const PORT = 9336;
const fs = require('fs');

(async () => {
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

  // Let's directly navigate to workspace: https://studio.tripo3d.ai/zh/workspace
  console.log('Navigating to workspace...');
  await send('Page.navigate', { url: 'https://studio.tripo3d.ai/zh/workspace' });
  await new Promise(r => setTimeout(r, 6000));

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_workspace_direct.png', Buffer.from(shot.data, 'base64'));

  const url = await send('Runtime.evaluate', { expression: 'location.href', returnByValue: true });
  console.log('Current URL:', url.result.value);

  ws.close();
})().catch(e => { console.error(e); process.exit(1); });
