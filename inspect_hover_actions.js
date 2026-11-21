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

  console.log('Navigating to https://studio.tripo3d.ai/assets ...');
  await send('Page.navigate', { url: 'https://studio.tripo3d.ai/assets' });
  await new Promise(r => setTimeout(r, 4000));

  // Find the first model card in assets
  const card = await send('Runtime.evaluate', {
    expression: `(() => {
      const img = [...document.querySelectorAll('img')].find(i => i.src && i.src.includes('1b252d22'));
      if (!img) return null;
      const el = img.closest('div[class*="item"], div[class*="card"]') || img.parentElement;
      const r = el.getBoundingClientRect();
      return { left: r.left, top: r.top, width: r.width, height: r.height };
    })()`,
    returnByValue: true
  });
  console.log('Card rect:', JSON.stringify(card.result.value, null, 2));

  if (card.result.value) {
    const cx = card.result.value.left + card.result.value.width / 2;
    const cy = card.result.value.top + card.result.value.height / 2;
    console.log(`Hovering over card at ${cx}, ${cy}...`);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: cx, y: cy });
    await new Promise(r => setTimeout(r, 1000));
  }

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_assets_hover.png', Buffer.from(shot.data, 'base64'));

  // Inspect any buttons or menus that appeared on hover
  const hoverElements = await send('Runtime.evaluate', {
    expression: `(() => {
      return [...document.querySelectorAll('*')].filter(el => {
        const t = (el.innerText || '').trim();
        return ['Download', 'Export', 'Rig', 'Edit', 'More', '...', 'GLB'].some(k => t.includes(k));
      }).map(el => ({
        tag: el.tagName,
        text: el.innerText.trim(),
        className: el.className
      }));
    })()`,
    returnByValue: true
  });
  console.log('Hover actions:', JSON.stringify(hoverElements.result.value, null, 2));

  ws.close();
})().catch(console.error);
