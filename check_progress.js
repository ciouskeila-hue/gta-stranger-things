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

  const check = await send('Runtime.evaluate', {
    expression: `(() => {
      const allText = document.body.innerText;
      const progressMatches = allText.match(/(\d+)\s*%/g);
      const queueMatches = allText.match(/(queue|generating|processing|progress|wait)/gi);

      // Look for right-hand asset grid items
      const rightPanel = document.querySelector('div[class*="assets"], aside, div[class*="sidebar"]') || document.body;
      const images = [...document.querySelectorAll('img')].map(img => ({
        src: img.src.slice(0, 100),
        rect: { top: img.getBoundingClientRect().top, left: img.getBoundingClientRect().left }
      }));

      return {
        url: location.href,
        progressMatches,
        queueMatches: queueMatches ? queueMatches.slice(0, 10) : [],
        imagesCount: images.length
      };
    })()`,
    returnByValue: true
  });
  console.log('Check result:', JSON.stringify(check.result.value, null, 2));

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_task_current.png', Buffer.from(shot.data, 'base64'));

  ws.close();
})().catch(console.error);
