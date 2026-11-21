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

  const bCoords = await send('Runtime.evaluate', {
    expression: `(() => {
      const el = [...document.querySelectorAll('*')].find(e => (e.innerText||'').trim() === 'Next' && e.children.length === 0);
      if (!el) return null;
      const btn = el.closest('button');
      if (!btn) return null;
      const r = btn.getBoundingClientRect();
      return { x: r.x + r.width/2, y: r.y + r.height/2, w: r.width, h: r.height };
    })()`,
    returnByValue: true
  });
  console.log('Next button exact coordinates:', bCoords.result.value);

  if (bCoords.result.value) {
    const { x, y } = bCoords.result.value;
    console.log(`Clicking exact Next button at ${x}, ${y}...`);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  }

  await new Promise(r => setTimeout(r, 3000));

  await send('Page.enable');
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  require('fs').writeFileSync('dl/tripo_after_next_btn.png', Buffer.from(shot.data, 'base64'));

  ws.close();
})().catch(console.error);
