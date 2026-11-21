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

  const cardDetails = await send('Runtime.evaluate', {
    expression: `(() => {
      // Find cards in the asset grid
      const cards = [...document.querySelectorAll('a, div')].filter(el => {
        const r = el.getBoundingClientRect();
        return r.width > 200 && r.height > 250 && r.top > 200;
      });
      return cards.map(c => {
        const r = c.getBoundingClientRect();
        return {
          tag: c.tagName,
          href: c.href || null,
          text: (c.innerText || '').slice(0, 50),
          x: r.left + r.width/2,
          y: r.top + r.height/2
        };
      }).slice(0, 6);
    })()`,
    returnByValue: true
  });
  console.log('Cards found:', JSON.stringify(cardDetails.result.value, null, 2));

  // Click the first card
  const first = cardDetails.result.value && cardDetails.result.value[0];
  if (first) {
    console.log(`Clicking first card at ${first.x}, ${first.y}...`);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: first.x, y: first.y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: first.x, y: first.y, button: 'left', clickCount: 1 });
  }

  await new Promise(r => setTimeout(r, 4000));
  await send('Page.enable');
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_card_detail.png', Buffer.from(shot.data, 'base64'));

  const curUrl = await send('Runtime.evaluate', { expression: 'location.href', returnByValue: true });
  console.log('Opened URL:', curUrl.result.value);

  ws.close();
})().catch(console.error);
