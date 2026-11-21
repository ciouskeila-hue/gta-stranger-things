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

  const cardDetails = await send('Runtime.evaluate', {
    expression: `(() => {
      const img = [...document.querySelectorAll('img')].find(i => i.src && i.src.includes('1b252d22'));
      if (!img) return { found: false };
      const card = img.closest('div[class*="group"]');

      // Get all child elements, attributes, Vue listeners or router-links
      return {
        found: true,
        html: card ? card.outerHTML.slice(0, 1000) : null,
        dataset: card ? card.dataset : null,
        parentHtml: card && card.parentElement ? card.parentElement.outerHTML.slice(0, 1000) : null
      };
    })()`,
    returnByValue: true
  });
  console.log('Card DOM details:', JSON.stringify(cardDetails.result.value, null, 2));

  ws.close();
})().catch(console.error);
