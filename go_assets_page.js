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

  console.log('Navigating to Assets page to get download and rig options...');
  await send('Page.navigate', { url: 'https://studio.tripo3d.ai/assets' });
  await new Promise(r => setTimeout(r, 4000));

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_assets_page.png', Buffer.from(shot.data, 'base64'));

  const items = await send('Runtime.evaluate', {
    expression: `(() => {
      return {
        url: location.href,
        links: [...document.querySelectorAll('a')].map(a => ({ href: a.href, text: a.innerText })),
        cards: [...document.querySelectorAll('div[class*="card"], div[class*="item"]')].map(c => c.innerText.trim()).filter(Boolean).slice(0, 10)
      };
    })()`,
    returnByValue: true
  });
  console.log('Assets page items:', JSON.stringify(items.result.value, null, 2));

  ws.close();
})().catch(console.error);
