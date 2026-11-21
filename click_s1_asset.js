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

  console.log('Finding newly generated Mike S1 model in assets...');
  const cardInfo = await send('Runtime.evaluate', {
    expression: `(() => {
      // Find asset item cards on the right panel
      const cards = [...document.querySelectorAll('div[class*="item"], div[class*="card"], div[class*="asset"]')].map(el => {
        const img = el.querySelector('img');
        const rect = el.getBoundingClientRect();
        return {
          rect: { top: rect.top, left: rect.left, width: rect.width, height: rect.height },
          text: el.innerText.trim(),
          imgSrc: img ? img.src : null
        };
      }).filter(c => c.rect.left > 1300 && c.rect.top > 150 && c.rect.width > 50 && c.rect.height > 50);

      // Find Rig button in left sidebar
      const rigBtn = [...document.querySelectorAll('*')].find(el => (el.innerText || '').trim() === 'Rig');
      const rigRect = rigBtn ? rigBtn.getBoundingClientRect() : null;

      return {
        cards: cards.slice(0, 5),
        rigRect: rigRect ? { top: rigRect.top, left: rigRect.left, width: rigRect.width, height: rigRect.height } : null
      };
    })()`,
    returnByValue: true
  });
  console.log('Cards:', JSON.stringify(cardInfo.result.value, null, 2));

  // Click on the first asset card (the new Mike S1 model)
  const firstCard = cardInfo.result.value.cards[0];
  if (firstCard) {
    const cx = firstCard.rect.left + firstCard.rect.width / 2;
    const cy = firstCard.rect.top + firstCard.rect.height / 2;
    console.log(`Clicking first asset card at ${cx}, ${cy}...`);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: cx, y: cy, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: cx, y: cy, button: 'left', clickCount: 1 });
  }

  await new Promise(r => setTimeout(r, 3000));

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_s1_card_clicked.png', Buffer.from(shot.data, 'base64'));

  ws.close();
})().catch(console.error);
