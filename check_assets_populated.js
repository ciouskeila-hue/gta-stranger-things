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

  console.log('Waiting 5s for assets to populate...');
  await new Promise(r => setTimeout(r, 5000));

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_assets_loaded.png', Buffer.from(shot.data, 'base64'));

  const items = await send('Runtime.evaluate', {
    expression: `(() => {
      return [...document.querySelectorAll('img')].map(i => ({
        src: i.src,
        rect: { top: i.getBoundingClientRect().top, left: i.getBoundingClientRect().left, width: i.getBoundingClientRect().width, height: i.getBoundingClientRect().height }
      })).filter(i => i.rect.top > 150);
    })()`,
    returnByValue: true
  });
  console.log('Asset images found:', JSON.stringify(items.result.value, null, 2));

  ws.close();
})().catch(console.error);
