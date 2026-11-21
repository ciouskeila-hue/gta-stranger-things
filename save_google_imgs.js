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

  const imgs = await send('Runtime.evaluate', {
    expression: `(() => {
      return [...document.querySelectorAll('img')].map((img, i) => {
        const r = img.getBoundingClientRect();
        return {
          i,
          src: img.src,
          alt: img.alt,
          w: r.width,
          h: r.height,
          x: r.left + r.width/2,
          y: r.top + r.height/2
        };
      }).filter(i => i.src && i.src.startsWith('data:image/jpeg;base64,') && i.h > 150);
    })()`,
    returnByValue: true
  });
  console.log(`Found ${imgs.result.value.length} tall base64 images`);

  // Save each image to disk
  imgs.result.value.forEach((img, idx) => {
    const b64 = img.src.replace(/^data:image\/jpeg;base64,/, '');
    const buf = Buffer.from(b64, 'base64');
    const outPath = `dl/mike_cand_${idx}.jpg`;
    fs.writeFileSync(outPath, buf);
    console.log(`Saved ${outPath}: size=${buf.length}, dim=${img.w}x${img.h}, alt=${img.alt}`);
  });

  ws.close();
})().catch(console.error);
