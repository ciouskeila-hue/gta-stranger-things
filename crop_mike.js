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

  const b64 = await send('Runtime.evaluate', {
    expression: `(() => {
      // Create offscreen canvas, load img, crop right half (x: 52% to 98%, y: 5% to 95%)
      const img = new Image();
      return new Promise((resolve) => {
        img.onload = () => {
          const canvas = document.createElement('canvas');
          const sx = Math.floor(img.naturalWidth * 0.52);
          const sy = Math.floor(img.naturalHeight * 0.05);
          const sw = Math.floor(img.naturalWidth * 0.44);
          const sh = Math.floor(img.naturalHeight * 0.90);
          canvas.width = sw;
          canvas.height = sh;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, sw, sh);
          ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
          resolve(canvas.toDataURL('image/png'));
        };
        // candidate 5 base64
        img.src = 'data:image/jpeg;base64,' + ${JSON.stringify(fs.readFileSync('dl/mike_cand_5.jpg').toString('base64'))};
      });
    })()`,
    awaitPromise: true,
    returnByValue: true
  });

  if (b64.result.value) {
    const data = b64.result.value.replace(/^data:image\/png;base64,/, '');
    fs.writeFileSync('dl/mike_clean_reference.png', Buffer.from(data, 'base64'));
    console.log('Saved clean cropped Mike reference to dl/mike_clean_reference.png');
  }

  ws.close();
})().catch(console.error);
