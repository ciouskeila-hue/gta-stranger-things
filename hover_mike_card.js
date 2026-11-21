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

  // Let's hover over the Mike thumbnail in the right panel to reveal the action buttons
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1835, y: 209 });
  await new Promise(r => setTimeout(r, 1000));

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_card_hover_revealed.png', Buffer.from(shot.data, 'base64'));

  // Inspect buttons that appeared
  const btns = await send('Runtime.evaluate', {
    expression: `(() => {
      const card = document.querySelector('img[src*="1b252d22"]') ? document.querySelector('img[src*="1b252d22"]').closest('div[class*="group"], div[class*="item"], div[class*="relative"]') : null;
      if (!card) return { foundCard: false };

      const buttons = [...card.querySelectorAll('button, svg, a')].map(b => ({
        tag: b.tagName,
        title: b.getAttribute('title') || b.getAttribute('aria-label'),
        rect: b.getBoundingClientRect()
      }));

      return {
        foundCard: true,
        buttons
      };
    })()`,
    returnByValue: true
  });
  console.log('Hover buttons on card:', JSON.stringify(btns.result.value, null, 2));

  ws.close();
})().catch(console.error);
