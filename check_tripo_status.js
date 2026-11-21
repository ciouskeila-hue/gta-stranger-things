const fs = require('fs');
(async () => {
  const PORT = 9336;
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find(t => t.type === 'page' && /tripo3d/.test(t.url));
  if (!page) {
    console.error('No tripo page found');
    return;
  }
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

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/current_tripo_page.png', Buffer.from(shot.data, 'base64'));
  console.log('Screenshot saved to dl/current_tripo_page.png');

  const state = await send('Runtime.evaluate', {
    expression: `(() => {
      return {
        url: location.href,
        buttons: [...document.querySelectorAll('button')].map(b => b.innerText.trim()).filter(Boolean),
        hasCanvas: !!document.querySelector('canvas'),
        imgs: [...document.querySelectorAll('img')].map(i => ({ src: i.src.slice(0, 80), w: i.naturalWidth, h: i.naturalHeight }))
      };
    })()`,
    returnByValue: true
  });
  console.log('State:', JSON.stringify(state.result.value, null, 2));

  ws.close();
})().catch(console.error);
