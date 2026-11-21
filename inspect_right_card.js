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

  const assets = await send('Runtime.evaluate', {
    expression: `(() => {
      // Find all clickable elements or links in the right asset container
      const container = document.querySelector('div[class*="assets"], aside, div[class*="sidebar"]') || document.body;
      const allDivs = [...document.querySelectorAll('*')].filter(el => {
        const r = el.getBoundingClientRect();
        return r.left > 1900 && r.top > 150 && r.top < 300 && r.width > 30;
      });

      return allDivs.map(el => ({
        tag: el.tagName,
        className: el.className,
        innerText: el.innerText,
        rect: el.getBoundingClientRect()
      }));
    })()`,
    returnByValue: true
  });
  console.log('Elements near Mike card:', JSON.stringify(assets.result.value, null, 2));

  ws.close();
})().catch(console.error);
