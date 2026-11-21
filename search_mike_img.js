const PORT = 9336;
const fs = require('fs');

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
  await send('Page.enable');

  console.log('Navigating to Google Images search for Mike Wheeler Stranger Things...');
  await send('Page.navigate', { url: 'https://www.google.com/search?tbm=isch&q=Mike+Wheeler+Stranger+Things+season+1+full+body' });
  await new Promise(r => setTimeout(r, 4000));

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/google_search.png', Buffer.from(shot.data, 'base64'));

  // Get first few image URLs
  const imgUrls = await send('Runtime.evaluate', {
    expression: `(() => {
      const imgs = [...document.querySelectorAll('img')].map(i => i.src).filter(s => s && s.startsWith('http'));
      return imgs.slice(0, 5);
    })()`,
    returnByValue: true
  });
  console.log('Images found:', imgUrls.result.value);

  ws.close();
})().catch(console.error);
