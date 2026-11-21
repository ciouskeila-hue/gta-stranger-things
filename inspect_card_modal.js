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
  await send('Page.enable');

  console.log('Waiting 5s for cards to finish rendering...');
  await new Promise(r => setTimeout(r, 5000));

  // Find the first card's exact bounding box
  const cardBox = await send('Runtime.evaluate', {
    expression: `(() => {
      const cards = [...document.querySelectorAll('div')].filter(d => {
        const r = d.getBoundingClientRect();
        return r.width > 250 && r.height > 350 && r.top > 250 && r.left < 400;
      });
      if (!cards.length) return null;
      const r = cards[0].getBoundingClientRect();
      return { x: r.left + r.width/2, y: r.top + r.height/2, w: r.width, h: r.height };
    })()`,
    returnByValue: true
  });
  console.log('Card box:', JSON.stringify(cardBox.result.value));

  if (cardBox.result.value) {
    const { x, y } = cardBox.result.value;
    console.log(`Clicking card at ${x}, ${y}...`);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  }

  await new Promise(r => setTimeout(r, 3000));

  // Inspect all visible buttons now
  const modalBtns = await send('Runtime.evaluate', {
    expression: `(() => {
      return [...document.querySelectorAll('button, div, span')].map(b => {
        const t = (b.innerText||'').trim();
        const r = b.getBoundingClientRect();
        return { text: t, tag: b.tagName, x: r.left + r.width/2, y: r.top + r.height/2, w: r.width, h: r.height };
      }).filter(b => b.w > 20 && b.h > 15 && /Export|Download|GLB|Rig|Edit in Workspace/i.test(b.text));
    })()`,
    returnByValue: true
  });
  console.log('Modal action buttons:', JSON.stringify(modalBtns.result.value, null, 2));

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_detail_modal.png', Buffer.from(shot.data, 'base64'));

  ws.close();
})().catch(console.error);
