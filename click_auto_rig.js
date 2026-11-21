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

  console.log('Inspecting Auto Rig button...');
  const res = await send('Runtime.evaluate', {
    expression: `(() => {
      const btn = [...document.querySelectorAll('button')].find(b => (b.innerText || '').includes('Auto Rig'));
      if (!btn) return { found: false };
      const r = btn.getBoundingClientRect();
      const disabled = btn.disabled || btn.getAttribute('aria-disabled') === 'true' || btn.classList.contains('disabled') || btn.classList.contains('opacity-50') || btn.classList.contains('cursor-not-allowed');
      return {
        found: true,
        text: btn.innerText,
        disabled,
        className: btn.className,
        rect: { left: r.left, top: r.top, width: r.width, height: r.height }
      };
    })()`,
    returnByValue: true
  });
  console.log('Auto Rig button info:', JSON.stringify(res.result.value, null, 2));

  // If disabled, check if model is selected. Click Mike card in right assets list first
  const clickCardRes = await send('Runtime.evaluate', {
    expression: `(() => {
      // Find Mike card in right sidebar
      const img = [...document.querySelectorAll('aside img, div[class*="asset"] img')].find(i => i.src && i.src.includes('1b252d22'));
      if (img) {
        const card = img.closest('div[class*="item"], div[class*="card"], div[class*="model"]') || img.parentElement;
        card.click();
        return { clickedCard: true, src: img.src };
      }
      return { clickedCard: false };
    })()`,
    returnByValue: true
  });
  console.log('Clicked Mike card in sidebar:', JSON.stringify(clickCardRes.result.value, null, 2));

  await new Promise(r => setTimeout(r, 2000));

  // Now attempt to click Auto Rig button
  const clickRigRes = await send('Runtime.evaluate', {
    expression: `(() => {
      const btn = [...document.querySelectorAll('button')].find(b => (b.innerText || '').includes('Auto Rig'));
      if (!btn) return { clicked: false, reason: 'not found' };
      btn.click();
      return { clicked: true, text: btn.innerText, disabled: btn.disabled };
    })()`,
    returnByValue: true
  });
  console.log('Click Auto Rig result:', JSON.stringify(clickRigRes.result.value, null, 2));

  await new Promise(r => setTimeout(r, 4000));

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_rig_clicked.png', Buffer.from(shot.data, 'base64'));

  ws.close();
})().catch(console.error);
