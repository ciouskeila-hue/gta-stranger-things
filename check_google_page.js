const fs = require('fs');
const PORT = 9336;

(async () => {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find(t => t.type === 'page' && /google/.test(t.url));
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
  fs.writeFileSync('dl/google_debug.png', Buffer.from(shot.data, 'base64'));

  const info = await send('Runtime.evaluate', {
    expression: `(() => {
      return {
        url: location.href,
        imgs: [...document.querySelectorAll('img')].map(i => ({
          src: i.src ? i.src.slice(0, 60) : '',
          w: i.getBoundingClientRect().width,
          h: i.getBoundingClientRect().height,
          alt: i.alt
        })).filter(i => i.h > 50)
      };
    })()`,
    returnByValue: true
  });
  console.log(JSON.stringify(info.result.value, null, 2));

  ws.close();
})().catch(console.error);
