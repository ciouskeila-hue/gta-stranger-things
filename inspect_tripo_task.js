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

  console.log('Inspecting page progress, assets panel, network/task state...');
  const info = await send('Runtime.evaluate', {
    expression: `(() => {
      // Check assets list on the right
      const assetItems = [...document.querySelectorAll('div[class*="asset"], div[class*="item"], div[class*="card"]')].map(el => ({
        text: el.innerText.trim(),
        className: el.className
      })).filter(x => x.text && x.text.length < 100);

      // Check center area
      const centerText = document.querySelector('main, div[class*="main"], div[class*="workspace"]') ?
        document.querySelector('main, div[class*="main"], div[class*="workspace"]').innerText : '';

      return {
        url: location.href,
        centerText: centerText.slice(0, 300),
        assetItems: assetItems.slice(0, 10)
      };
    })()`,
    returnByValue: true
  });
  console.log('Page info:', JSON.stringify(info.result.value, null, 2));

  ws.close();
})().catch(console.error);
