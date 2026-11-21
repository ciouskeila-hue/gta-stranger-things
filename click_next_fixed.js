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

  const info = await send('Runtime.evaluate', {
    expression: `(() => {
      const el = [...document.querySelectorAll('*')].find(e => (e.innerText||'').trim() === 'Next' && e.children.length === 0);
      if (!el) return null;
      const btn = el.closest('button');
      if (!btn) return null;
      const r = btn.getBoundingClientRect();
      return {
        left: r.left, top: r.top, width: r.width, height: r.height,
        x: r.left + r.width/2,
        y: r.top + r.height/2
      };
    })()`,
    returnByValue: true
  });
  console.log('Button rect:', JSON.stringify(info.result.value));

  if (info.result.value) {
    const { x, y } = info.result.value;
    console.log(`Clicking exact center at ${x}, ${y}...`);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  }

  await new Promise(r => setTimeout(r, 3000));
  await send('Page.enable');
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  require('fs').writeFileSync('dl/tripo_after_fixed_click.png', Buffer.from(shot.data, 'base64'));

  ws.close();
})().catch(console.error);
