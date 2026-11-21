const fs = require('fs');
const PORT = 9336;

async function pollUntilDone() {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find(t => t.type === 'page' && /tripo3d/.test(t.url));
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

  // Completely clean any persistent promo popups from DOM so view is 100% unobstructed
  await send('Runtime.evaluate', {
    expression: `(() => {
      [...document.querySelectorAll('div')].forEach(d => {
        if (d.innerText.includes('Limited-time Offer') || d.innerText.includes('Up to 60% OFF')) {
          d.remove();
        }
      });
    })()`
  });

  console.log('Watching for 3D model generation to finish (spinning dots in canvas)...');

  for (let i = 0; i < 30; i++) {
    await new Promise(r => setTimeout(r, 6000));

    const check = await send('Runtime.evaluate', {
      expression: `(() => {
        // Clean popups
        [...document.querySelectorAll('div')].forEach(d => {
          if (d.innerText.includes('Limited-time Offer') || d.innerText.includes('Up to 60% OFF')) d.remove();
        });

        const btns = [...document.querySelectorAll('button')].map(b => (b.innerText||'').trim());
        const hasDownload = btns.some(t => /Download|下载|Export|导出/.test(t));
        const rightTools = [...document.querySelectorAll('button, div')].filter(el => {
          const r = el.getBoundingClientRect();
          return r.left > 800 && r.top < 200 && r.width > 20 && r.height > 20;
        }).map(e => (e.innerText||'').trim());

        return {
          hasDownload,
          btns: btns.filter(b => b.length > 0 && b.length < 30).slice(0, 15),
          rightTools
        };
      })()`,
      returnByValue: true
    });

    console.log(`[${(i+1)*6}s] Buttons:`, JSON.stringify(check.result.value.btns));

    if (check.result.value.hasDownload) {
      console.log('Download button appeared!');
      break;
    }
  }

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_model_ready_view.png', Buffer.from(shot.data, 'base64'));

  ws.close();
}

pollUntilDone().catch(console.error);
