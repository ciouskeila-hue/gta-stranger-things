const fs = require('fs');
const PORT = 9336;

async function trackAgent() {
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

  console.log('Tracking Canvas Agent generation...');
  for (let i = 0; i < 20; i++) {
    await new Promise(r => setTimeout(r, 6000));

    const status = await send('Runtime.evaluate', {
      expression: `(() => {
        const chatText = [...document.querySelectorAll('div, p, span')].filter(el => {
          const r = el.getBoundingClientRect();
          return r.left > 1500 && r.top < 850 && (el.innerText||'').trim().length > 3;
        }).map(e => e.innerText.trim());

        const images = [...document.querySelectorAll('img')].filter(img => {
          const r = img.getBoundingClientRect();
          return r.width > 80 && r.height > 80;
        }).map(img => ({
          src: img.src ? img.src.slice(0, 80) : '',
          fullSrc: img.src,
          w: img.naturalWidth,
          h: img.naturalHeight,
          x: img.getBoundingClientRect().left + img.getBoundingClientRect().width/2,
          y: img.getBoundingClientRect().top + img.getBoundingClientRect().height/2
        }));

        const isProcessing = document.body.innerText.includes('You can\'t send a new message while the agent is processing') ||
                             document.body.innerText.includes('Understanding the request') ||
                             document.body.innerText.includes('Generating');

        return {
          isProcessing,
          recentMsg: chatText.slice(-5),
          images
        };
      })()`,
      returnByValue: true
    });

    console.log(`[${(i+1)*6}s] Processing: ${status.result.value.isProcessing}, Images on canvas: ${status.result.value.images.length}`);
    if (status.result.value.recentMsg && status.result.value.recentMsg.length) {
      console.log('Recent status:', status.result.value.recentMsg.slice(-2));
    }

    // If new images appeared or processing completed
    if (status.result.value.images.length > 2 || (!status.result.value.isProcessing && i > 3)) {
      console.log('Generated content appeared on canvas!');
      break;
    }
  }

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_canvas_agent_result.png', Buffer.from(shot.data, 'base64'));

  ws.close();
}

trackAgent().catch(console.error);
