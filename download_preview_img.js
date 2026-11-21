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

  const mainSideImg = await send('Runtime.evaluate', {
    expression: `(() => {
      // Find the preview pane image
      const previewImg = document.querySelector('img[name="d29Mw"], img.sFlh5c.pT0Scc.iPVvYb') ||
                         [...document.querySelectorAll('img')].find(i => {
                           const r = i.getBoundingClientRect();
                           return r.width > 200 && r.height > 250 && r.left > 300;
                         });
      if (!previewImg) return null;
      return { src: previewImg.src, w: previewImg.naturalWidth, h: previewImg.naturalHeight };
    })()`,
    returnByValue: true
  });
  console.log('Main preview img:', JSON.stringify(mainSideImg.result.value));

  if (mainSideImg.result.value && mainSideImg.result.value.src) {
    const src = mainSideImg.result.value.src;
    if (src.startsWith('data:image')) {
      const b64 = src.replace(/^data:image\/[^;]+;base64,/, '');
      fs.writeFileSync('dl/mike_standard_ref.png', Buffer.from(b64, 'base64'));
      console.log('Saved data url to dl/mike_standard_ref.png');
    } else {
      console.log('Fetching HTTP src:', src);
      // Fetch via browser context
      const b64data = await send('Runtime.evaluate', {
        expression: `(async (url) => {
          const resp = await fetch(url);
          const blob = await resp.blob();
          return new Promise(res => {
            const reader = new FileReader();
            reader.onloadend = () => res(reader.result);
            reader.readAsDataURL(blob);
          });
        })(${JSON.stringify(src)})`,
        awaitPromise: true,
        returnByValue: true
      });
      const b64 = b64data.result.value.replace(/^data:image\/[^;]+;base64,/, '');
      fs.writeFileSync('dl/mike_standard_ref.png', Buffer.from(b64, 'base64'));
      console.log('Successfully saved image to dl/mike_standard_ref.png!');
    }
  }

  ws.close();
})().catch(console.error);
