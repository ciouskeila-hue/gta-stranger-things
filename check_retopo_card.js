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

  console.log('Inspecting retopology status on top right asset card...');
  const cardStatus = await send('Runtime.evaluate', {
    expression: `(() => {
      const cards = [...document.querySelectorAll('div[class*="group"], div[class*="relative"]')].map(el => ({
        text: el.innerText.trim(),
        rect: el.getBoundingClientRect()
      })).filter(c => c.rect.left > 1650 && c.rect.top > 120 && c.rect.top < 300);

      return {
        cards
      };
    })()`,
    returnByValue: true
  });
  console.log('Cards:', JSON.stringify(cardStatus.result.value, null, 2));

  ws.close();
})().catch(console.error);
