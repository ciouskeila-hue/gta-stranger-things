const PORT = 9336;
const fs = require('fs');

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

  // Find Game Assets
  const target = await send('Runtime.evaluate', {
    expression: `(() => {
      const all = [...document.querySelectorAll('*')].filter(e => (e.innerText||'').trim() === 'Game Assets');
      return all.map(e => {
        const r = e.getBoundingClientRect();
        return { tag: e.tagName, x: r.x+r.width/2, y: r.y+r.height/2, w: r.width, h: r.height };
      });
    })()`,
    returnByValue: true
  });
  console.log('Game Assets:', JSON.stringify(target.result.value));

  const t = target.result.value && target.result.value[0];
  const clickX = t ? t.x : 495;
  const clickY = t ? t.y : 513;

  console.log('Clicking Game Assets at', clickX, clickY);
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: clickX, y: clickY, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: clickX, y: clickY, button: 'left', clickCount: 1 });
  await new Promise(r => setTimeout(r, 1500));

  // Check for Next button or Next step
  const nextBtn = await send('Runtime.evaluate', {
    expression: `(() => {
      const btns = [...document.querySelectorAll('button, div')].filter(b => {
        const text = (b.innerText||'').trim();
        const r = b.getBoundingClientRect();
        return (text === 'Next' || text === 'Get Started' || text === 'Continue') && r.width > 20 && r.height > 10;
      });
      return btns.map(b => {
        const r = b.getBoundingClientRect();
        return { tag: b.tagName, text: b.innerText.trim(), x: r.x+r.width/2, y: r.y+r.height/2 };
      });
    })()`,
    returnByValue: true
  });
  console.log('Next button:', JSON.stringify(nextBtn.result.value));

  if (nextBtn.result.value && nextBtn.result.value[0]) {
    const nb = nextBtn.result.value[0];
    console.log('Clicking Next at', nb.x, nb.y);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: nb.x, y: nb.y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: nb.x, y: nb.y, button: 'left', clickCount: 1 });
    await new Promise(r => setTimeout(r, 2000));
  }

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_after_game_assets.png', Buffer.from(shot.data, 'base64'));

  ws.close();
})().catch(e => { console.error(e); process.exit(1); });
