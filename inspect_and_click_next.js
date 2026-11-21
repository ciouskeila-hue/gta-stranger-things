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
      if (!el) return 'no element';
      const r = el.getBoundingClientRect();
      const btn = el.closest('button');
      const br = btn ? btn.getBoundingClientRect() : null;
      return {
        el: { tag: el.tagName, rect: r },
        btn: btn ? { tag: btn.tagName, class: btn.className, rect: br, disabled: btn.disabled } : null,
        viewport: { w: window.innerWidth, h: window.innerHeight }
      };
    })()`,
    returnByValue: true
  });
  console.log('Next button details:', JSON.stringify(info.result.value, null, 2));

  const btn = info.result.value.btn;
  if (btn) {
    const cx = btn.rect.x + btn.rect.width / 2;
    const cy = btn.rect.y + btn.rect.height / 2;
    console.log(`Clicking exact center of Next button at ${cx}, ${cy}...`);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: cx, y: cy });
    await new Promise(r => setTimeout(r, 100));
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: cx, y: cy, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: cx, y: cy, button: 'left', clickCount: 1 });
  }

  await new Promise(r => setTimeout(r, 3000));
  await send('Page.enable');
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  require('fs').writeFileSync('dl/tripo_after_exact_click.png', Buffer.from(shot.data, 'base64'));

  ws.close();
})().catch(console.error);
