const fs = require('fs');
const PORT = 9336;

async function pollRealDone() {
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

  console.log('Watching Generate Image node...');
  for (let i = 0; i < 20; i++) {
    await new Promise(r => setTimeout(r, 5000));

    const check = await send('Runtime.evaluate', {
      expression: `(() => {
        // Find Generate Image node
        const genNode = [...document.querySelectorAll('*')].find(el => (el.innerText||'').trim() === 'Generate Image');
        if (!genNode) return { status: 'no genNode' };
        const card = genNode.closest('div[class*="node"], div[class*="card"]') || genNode.parentElement.parentElement;
        const imgs = card ? [...card.querySelectorAll('img')].map(i => i.src) : [];
        const isGenerating = card ? card.innerText.includes('Generating') : false;
        return {
          isGenerating,
          imgCount: imgs.length,
          imgs
        };
      })()`,
      returnByValue: true
    });

    console.log(`[${(i+1)*5}s]`, JSON.stringify(check.result.value));

    if (!check.result.value.isGenerating && check.result.value.imgCount > 0) {
      console.log('Image generation complete!');
      break;
    }
  }

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_canvas_img_real_done.png', Buffer.from(shot.data, 'base64'));

  // Also grab any generated image urls from canvas
  const allImgs = await send('Runtime.evaluate', {
    expression: `(() => {
      return [...document.querySelectorAll('img')].map(i => ({
        src: i.src,
        w: i.naturalWidth,
        h: i.naturalHeight,
        rect: i.getBoundingClientRect()
      })).filter(i => i.rect.left > 500 && i.rect.left < 800);
    })()`,
    returnByValue: true
  });
  console.log('Images in node:', JSON.stringify(allImgs.result.value, null, 2));

  ws.close();
}

pollRealDone().catch(console.error);
