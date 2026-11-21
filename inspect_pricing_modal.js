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
      const allModals = [...document.querySelectorAll('div')].filter(d => {
        const s = window.getComputedStyle(d);
        return (s.position === 'fixed' || s.position === 'absolute') && d.innerText.includes('Start Creating Your Way');
      });
      const topModal = allModals[allModals.length - 1];
      if (!topModal) return 'no modal found';

      // find all buttons and SVGs in this modal
      const interactive = [...topModal.querySelectorAll('button, svg, [role=button], a')].map(el => {
        const r = el.getBoundingClientRect();
        return {
          tag: el.tagName,
          text: (el.innerText || '').trim(),
          class: el.className ? (typeof el.className === 'string' ? el.className : el.className.baseVal) : '',
          x: r.left + r.width/2,
          y: r.top + r.height/2,
          w: r.width,
          h: r.height
        };
      });

      // also check if Free card is clickable
      const freeEl = [...topModal.querySelectorAll('*')].find(e => (e.innerText||'').trim() === 'Free');
      const fr = freeEl ? freeEl.getBoundingClientRect() : null;

      return {
        modalRect: topModal.getBoundingClientRect(),
        interactive,
        freeRect: fr ? { x: fr.left, y: fr.top, w: fr.width, h: fr.height } : null
      };
    })()`,
    returnByValue: true
  });
  console.log('Modal details:', JSON.stringify(info.result.value, null, 2));

  // If there's an X or close button, or Free plan card
  const val = info.result.value;
  if (val && val.freeRect) {
    const fx = val.freeRect.x + 50;
    const fy = val.freeRect.y + 20;
    console.log(`Clicking Free plan at ${fx}, ${fy}...`);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: fx, y: fy, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: fx, y: fy, button: 'left', clickCount: 1 });
    await new Promise(r => setTimeout(r, 1000));
  }

  // Look for any close button (e.g. svg at top right of modal)
  const closeBtn = val.interactive ? val.interactive.find(b => b.x > 850 && b.y < 200) : null;
  if (closeBtn) {
    console.log(`Clicking close button at ${closeBtn.x}, ${closeBtn.y}...`);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: closeBtn.x, y: closeBtn.y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: closeBtn.x, y: closeBtn.y, button: 'left', clickCount: 1 });
  }

  await new Promise(r => setTimeout(r, 2000));
  await send('Page.enable');
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  require('fs').writeFileSync('dl/tripo_after_plan_interact.png', Buffer.from(shot.data, 'base64'));

  ws.close();
})().catch(console.error);
