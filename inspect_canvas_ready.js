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

  console.log('Waiting 6s for canvas page to load completely...');
  await new Promise(r => setTimeout(r, 6000));

  // Inspect what appeared
  const info = await send('Runtime.evaluate', {
    expression: `(() => {
      const cards = [...document.querySelectorAll('div, button')].filter(el => {
        const t = (el.innerText||'').trim();
        return t && (t.includes('New') || t.includes('Create') || t.includes('Template') || t.includes('Character') || t.includes('Multi-View'));
      }).map(el => {
        const r = el.getBoundingClientRect();
        return { text: el.innerText.trim().slice(0, 40), tag: el.tagName, x: r.left + r.width/2, y: r.top + r.height/2, w: r.width, h: r.height };
      }).filter(b => b.w > 20 && b.h > 15);
      return { url: location.href, cards: cards.slice(0, 15) };
    })()`,
    returnByValue: true
  });
  console.log('Loaded elements:', JSON.stringify(info.result.value, null, 2));

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_canvas_ready.png', Buffer.from(shot.data, 'base64'));

  ws.close();
})().catch(console.error);
