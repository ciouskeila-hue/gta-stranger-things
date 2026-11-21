const fs = require('fs');
const PORT = 9336;

(async () => {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find(t => t.type === 'page' && /google/.test(t.url));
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

  // Let's directly navigate to google search for Mike wheeler standee or threezero clean
  await send('Page.navigate', { url: 'https://www.google.com/search?tbm=isch&q=Stranger+Things+Mike+Wheeler+Cardboard+Cutout+white+background' });
  await new Promise(r => setTimeout(r, 4000));

  const result = await send('Runtime.evaluate', {
    expression: `(() => {
      const imgs = [...document.querySelectorAll('img')].filter(i => {
        const r = i.getBoundingClientRect();
        return r.height > 150 && i.src && i.src.startsWith('data:image/jpeg;base64,');
      });
      return imgs.map(i => ({ src: i.src, alt: i.alt }));
    })()`,
    returnByValue: true
  });
  console.log('Found cutout images:', result.result.value.length);

  result.result.value.slice(0, 5).forEach((item, i) => {
    const b64 = item.src.replace(/^data:image\/[^;]+;base64,/, '');
    fs.writeFileSync(`dl/cutout_${i}.jpg`, Buffer.from(b64, 'base64'));
    console.log(`Saved dl/cutout_${i}.jpg: ${item.alt}`);
  });

  ws.close();
})().catch(console.error);
