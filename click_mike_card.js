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

  console.log('Finding img with 1b252d22 and clicking its card/container...');
  const res = await send('Runtime.evaluate', {
    expression: `(() => {
      const img = [...document.querySelectorAll('img')].find(i => i.src && i.src.includes('1b252d22'));
      if (!img) return { found: false };
      const card = img.closest('div[class*="item"], div[class*="card"], div[class*="model"]') || img.parentElement;
      const r = (card || img).getBoundingClientRect();
      const rect = { left: r.left, top: r.top, width: r.width, height: r.height };
      (card || img).click();
      return { found: true, rect, src: img.src };
    })()`,
    returnByValue: true
  });
  console.log('Click result:', JSON.stringify(res.result.value, null, 2));

  await new Promise(r => setTimeout(r, 4000));

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_s1_detail_loaded.png', Buffer.from(shot.data, 'base64'));

  const curUrl = await send('Runtime.evaluate', { expression: 'location.href', returnByValue: true });
  console.log('Current URL:', curUrl.result.value);

  ws.close();
})().catch(console.error);
