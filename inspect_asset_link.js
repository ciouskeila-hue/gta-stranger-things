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

  // Find the anchor <a> element wrapping the Mike card
  const linkInfo = await send('Runtime.evaluate', {
    expression: `(() => {
      const img = [...document.querySelectorAll('img')].find(i => i.src && i.src.includes('1b252d22'));
      if (!img) return { found: false };
      const a = img.closest('a');
      const card = img.closest('div[class*="item"], div[class*="card"]') || img.parentElement;
      return {
        found: true,
        imgSrc: img.src,
        href: a ? a.href : null,
        cardTag: card ? card.tagName : null,
        cardClass: card ? card.className : null
      };
    })()`,
    returnByValue: true
  });
  console.log('Mike asset link:', JSON.stringify(linkInfo.result.value, null, 2));

  // If there is an href, navigate to it or inspect it
  if (linkInfo.result.value && linkInfo.result.value.href) {
    console.log('Navigating to asset detail href:', linkInfo.result.value.href);
    await send('Page.navigate', { url: linkInfo.result.value.href });
    await new Promise(r => setTimeout(r, 4000));

    const shot = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync('dl/tripo_asset_direct_nav.png', Buffer.from(shot.data, 'base64'));

    const btns = await send('Runtime.evaluate', {
      expression: `(() => {
        return [...document.querySelectorAll('button')].map(b => b.innerText.trim()).filter(Boolean);
      })()`,
      returnByValue: true
    });
    console.log('Buttons on target page:', btns.result.value);
  }

  ws.close();
})().catch(console.error);
