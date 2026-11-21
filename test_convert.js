const fs = require('fs');
const PORT = 9336;

async function run() {
  console.log('Connecting to browser...');
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find(t => t.type === 'page' && /canvas/.test(t.url));
  if (!page) { console.log('no canvas page'); return; }
  console.log('Connecting ws to:', page.webSocketDebuggerUrl);

  const ws = new globalThis.WebSocket(page.webSocketDebuggerUrl);
  await new Promise(r => ws.onopen = r);
  console.log('WS connected!');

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

  const fileData = fs.readFileSync('dl/mike_s1_photo.webp').toString('base64');
  console.log('Converting webp to png in browser...');

  const pngBase64 = await send('Runtime.evaluate', {
    expression: `(async () => {
      return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          const c = document.createElement('canvas');
          c.width = img.naturalWidth;
          c.height = img.naturalHeight;
          const ctx = c.getContext('2d');
          ctx.drawImage(img, 0, 0);
          resolve(c.toDataURL('image/png'));
        };
        img.onerror = reject;
        img.src = 'data:image/webp;base64,' + ${JSON.stringify(fileData)};
      });
    })()`,
    awaitPromise: true,
    returnByValue: true
  });

  const b64 = pngBase64.result.value.replace(/^data:image\/png;base64,/, '');
  const outPng = 'C:\\Users\\pc\\gta-web\\dl\\mike_s1_photo.png';
  fs.writeFileSync(outPng, Buffer.from(b64, 'base64'));
  console.log('Saved PNG to', outPng);

  ws.close();
}

run().catch(e => console.error('Run failed:', e));
