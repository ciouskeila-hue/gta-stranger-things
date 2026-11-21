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
  await send('Page.enable');

  // Search specifically for Stranger Things Season 1 Mike Wheeler character face and outfit
  console.log('Searching Google for Season 1 Mike Wheeler...');
  await send('Page.navigate', { url: 'https://www.google.com/search?tbm=isch&q=Stranger+Things+season+1+Mike+Wheeler+jacket+shirt' });
  await new Promise(r => setTimeout(r, 4000));

  const imgs = await send('Runtime.evaluate', {
    expression: `(() => {
      return [...document.querySelectorAll('img')].map(i => {
        const r = i.getBoundingClientRect();
        return {
          src: i.src,
          alt: i.alt,
          w: r.width,
          h: r.height,
          x: r.left + r.width/2,
          y: r.top + r.height/2
        };
      }).filter(i => i.src && i.src.startsWith('data:image/jpeg;base64,') && i.h > 120);
    })()`,
    returnByValue: true
  });
  console.log(`Found ${imgs.result.value.length} Season 1 images`);

  imgs.result.value.slice(0, 5).forEach((item, idx) => {
    const b64 = item.src.replace(/^data:image\/jpeg;base64,/, '');
    fs.writeFileSync(`dl/mike_s1_cand_${idx}.jpg`, Buffer.from(b64, 'base64'));
    console.log(`Saved dl/mike_s1_cand_${idx}.jpg: ${item.alt}`);
  });

  ws.close();
})().catch(console.error);
