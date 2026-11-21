const fs = require('fs');
const PORT = 9336;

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

  // Let's inspect network / task history or assets page
  console.log('Navigating to https://studio.tripo3d.ai/assets ...');
  await send('Page.navigate', { url: 'https://studio.tripo3d.ai/assets' });
  await new Promise(r => setTimeout(r, 6000));

  const assetInfo = await send('Runtime.evaluate', {
    expression: `(() => {
      const cards = [...document.querySelectorAll('div, a')].filter(el => {
        const r = el.getBoundingClientRect();
        return r.width > 100 && r.height > 100 && r.top > 80;
      });
      return {
        url: location.href,
        text: document.body.innerText.slice(0, 400),
        cardCount: cards.length
      };
    })()`,
    returnByValue: true
  });
  console.log('Assets page info:', JSON.stringify(assetInfo.result.value, null, 2));

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_my_assets.png', Buffer.from(shot.data, 'base64'));

  ws.close();
})().catch(console.error);
