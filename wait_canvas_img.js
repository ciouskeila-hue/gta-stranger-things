const fs = require('fs');
const PORT = 9336;

async function waitImageDone() {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find(t => t.type === 'page' && /canvas/.test(t.url));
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

  console.log('Polling Generate Image node completion...');
  for (let i = 0; i < 25; i++) {
    await new Promise(r => setTimeout(r, 5000));

    const check = await send('Runtime.evaluate', {
      expression: `(() => {
        const text = document.body.innerText;
        const isGen = text.includes('Generating...');
        // Look for image inside the Generate Image node on canvas
        const nodeImgs = [...document.querySelectorAll('img')].map(img => {
          const r = img.getBoundingClientRect();
          return {
            src: img.src,
            w: img.naturalWidth,
            h: img.naturalHeight,
            left: r.left,
            top: r.top,
            width: r.width,
            height: r.height
          };
        }).filter(i => i.w > 200 && i.h > 200);

        return {
          isGen,
          nodeImgs
        };
      })()`,
      returnByValue: true
    });

    console.log(`[${(i+1)*5}s] Generating: ${check.result.value.isGen}, Images found: ${check.result.value.nodeImgs.length}`);

    if (!check.result.value.isGen && check.result.value.nodeImgs.length > 0) {
      console.log('Generate Image node finished!');
      break;
    }
  }

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_canvas_img_done.png', Buffer.from(shot.data, 'base64'));

  ws.close();
}

waitImageDone().catch(console.error);
