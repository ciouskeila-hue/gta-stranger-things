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
      const modal = document.querySelector('div[class*="fixed z-60"]');
      if (!modal) return 'no modal z-60';
      const btns = [...modal.querySelectorAll('button, svg, [role=button]')].map(b => {
        const r = b.getBoundingClientRect();
        return {
          tag: b.tagName,
          text: (b.innerText||'').trim(),
          class: b.className,
          r: { x: r.left, y: r.top, w: r.width, h: r.height }
        };
      });
      return { text: modal.innerText.slice(0, 200), btns };
    })()`,
    returnByValue: true
  });
  console.log('Top modal info:', JSON.stringify(info.result.value, null, 2));

  // Find close button (often top right of modal or an X svg)
  const closeRes = await send('Runtime.evaluate', {
    expression: `(() => {
      const modal = document.querySelector('div[class*="fixed z-60"]');
      if (!modal) return 'no modal';
      // Look for button with close or svg near top right
      const mr = modal.getBoundingClientRect();
      const closeEl = [...modal.querySelectorAll('*')].find(el => {
        const r = el.getBoundingClientRect();
        return r.width > 10 && r.width < 50 && r.height > 10 && r.height < 50 && (r.top - mr.top < 60) && (mr.right - r.right < 60);
      });
      if (closeEl) {
        closeEl.click();
        return 'clicked top-right close element: ' + closeEl.tagName;
      }
      return 'no close element found';
    })()`,
    returnByValue: true
  });
  console.log('Close result:', closeRes.result.value);

  await new Promise(r => setTimeout(r, 2000));
  await send('Page.enable');
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  require('fs').writeFileSync('dl/tripo_after_modal_close.png', Buffer.from(shot.data, 'base64'));

  ws.close();
})().catch(console.error);
