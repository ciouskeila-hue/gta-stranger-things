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

  const info = await send('Runtime.evaluate', {
    expression: `(() => {
      return {
        innerWidth: window.innerWidth,
        innerHeight: window.innerHeight,
        assetsBtn: (() => {
          const b = [...document.querySelectorAll('*')].find(e => (e.innerText || '').trim() === 'Assets');
          return b ? b.getBoundingClientRect() : null;
        })(),
        allImgs: [...document.querySelectorAll('img')].map(i => ({
          src: i.src.slice(0, 100),
          rect: i.getBoundingClientRect()
        })).filter(i => i.rect.left > window.innerWidth / 2)
      };
    })()`,
    returnByValue: true
  });
  console.log('Window & right images info:', JSON.stringify(info.result.value, null, 2));

  ws.close();
})().catch(console.error);
