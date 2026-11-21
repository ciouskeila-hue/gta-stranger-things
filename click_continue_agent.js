const fs = require('fs');
const PORT = 9336;

(async () => {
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

  // Find "Continue" button with yellow background in the right panel
  const continueBtn = await send('Runtime.evaluate', {
    expression: `(() => {
      const btn = [...document.querySelectorAll('button')].find(b => (b.innerText||'').includes('Continue'));
      if (!btn) return null;
      const r = btn.getBoundingClientRect();
      return { text: btn.innerText, x: r.left + r.width/2, y: r.top + r.height/2 };
    })()`,
    returnByValue: true
  });
  console.log('Continue button:', JSON.stringify(continueBtn.result.value));

  if (continueBtn.result.value) {
    const { x, y } = continueBtn.result.value;
    console.log(`Clicking Continue at ${x}, ${y}...`);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  }

  // Poll for 30s to watch the image node appear on canvas
  console.log('Waiting for AI generation node on canvas...');
  for (let i = 0; i < 6; i++) {
    await new Promise(r => setTimeout(r, 5000));
    const status = await send('Runtime.evaluate', {
      expression: `(() => {
        const text = document.body.innerText;
        const imgs = [...document.querySelectorAll('img')].map(i => ({
          src: i.src ? i.src.slice(0, 80) : '',
          w: i.naturalWidth,
          h: i.naturalHeight,
          rect: i.getBoundingClientRect()
        })).filter(i => i.w > 100 && i.h > 100);
        return {
          isDone: text.includes('Completed') || text.includes('Finished'),
          imgCount: imgs.length,
          imgs
        };
      })()`,
      returnByValue: true
    });
    console.log(`[${(i+1)*5}s] Images on canvas:`, status.result.value.imgCount);
    if (status.result.value.imgCount > 0) {
      console.log('Generated images found:', JSON.stringify(status.result.value.imgs));
      break;
    }
  }

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_canvas_apose_generating.png', Buffer.from(shot.data, 'base64'));

  ws.close();
})().catch(console.error);
