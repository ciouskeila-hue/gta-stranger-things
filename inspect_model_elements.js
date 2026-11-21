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
  await send('Network.enable');

  console.log('Navigating to model detail page...');
  await send('Page.navigate', { url: 'https://studio.tripo3d.ai/3d-model/f53e4c07-4252-4abc-9471-fea6380cdd02' });
  await new Promise(r => setTimeout(r, 4000));

  // Find all buttons, links, or svg icons on this page
  const pageElements = await send('Runtime.evaluate', {
    expression: `(() => {
      const allButtons = [...document.querySelectorAll('button, a, div[role="button"]')].map(el => {
        const r = el.getBoundingClientRect();
        return {
          tag: el.tagName,
          text: el.innerText.trim(),
          aria: el.getAttribute('aria-label'),
          title: el.getAttribute('title'),
          rect: { left: r.left, top: r.top, width: r.width, height: r.height }
        };
      }).filter(b => b.rect.width > 0 && b.rect.height > 0);

      return {
        url: location.href,
        elements: allButtons
      };
    })()`,
    returnByValue: true
  });

  console.log('Page elements count:', pageElements.result.value.elements.length);
  console.log('Elements:', JSON.stringify(pageElements.result.value.elements, null, 2));

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_detail_buttons.png', Buffer.from(shot.data, 'base64'));

  ws.close();
})().catch(console.error);
