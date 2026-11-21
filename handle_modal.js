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

  // Click "Accept All" cookies first
  const accept = await send('Runtime.evaluate', {
    expression: `(() => {
      const b = [...document.querySelectorAll('button')].find(x => (x.innerText||'').trim() === 'Accept All');
      if (b) { const r = b.getBoundingClientRect(); return { x: r.x+r.width/2, y: r.y+r.height/2 }; }
      return null;
    })()`,
    returnByValue: true
  });
  if (accept.result.value) {
    console.log('Clicking Accept All cookies...');
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: accept.result.value.x, y: accept.result.value.y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: accept.result.value.x, y: accept.result.value.y, button: 'left', clickCount: 1 });
    await new Promise(r => setTimeout(r, 1000));
  }

  // Check the modal options
  const modalInfo = await send('Runtime.evaluate', {
    expression: `(() => {
      const all = [...document.querySelectorAll('*')].filter(el => {
        const t = (el.innerText||'').trim();
        const r = el.getBoundingClientRect();
        return t && r.width > 20 && r.height > 10;
      }).map(el => {
        const r = el.getBoundingClientRect();
        return { tag: el.tagName, text: el.innerText.trim().slice(0, 30), x: r.x+r.width/2, y: r.y+r.height/2, w: r.width, h: r.height };
      });
      return all.slice(0, 40);
    })()`,
    returnByValue: true
  });
  console.log('Modal elements:', JSON.stringify(modalInfo.result.value, null, 2));

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_modal_ready.png', Buffer.from(shot.data, 'base64'));

  ws.close();
})().catch(e => { console.error(e); process.exit(1); });
