const fs = require('fs');
const PORT = 9336;

async function waitDone() {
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

  console.log('Polling generation progress...');
  let finished = false;

  for (let attempt = 0; attempt < 40; attempt++) {
    await new Promise(r => setTimeout(r, 6000));

    const res = await send('Runtime.evaluate', {
      expression: `(() => {
        // Dismiss guide and offer overlays if any
        [...document.querySelectorAll('div')].forEach(d => {
          if ((d.innerText.includes('Guide') || d.innerText.includes('Limited-time Offer')) &&
              (window.getComputedStyle(d).position === 'fixed' || window.getComputedStyle(d).position === 'absolute') &&
              d.getBoundingClientRect().width > 100) {
            d.remove();
          }
        });

        const isGenerating = document.body.innerText.includes('Generating...');
        const hasDownload = [...document.querySelectorAll('button, a')].some(b => (b.innerText||'').includes('Download') || (b.innerText||'').includes('下载') || (b.innerText||'').includes('Export'));
        const rigBtn = document.querySelector('div[class*="Rig"], button[class*="Rig"]') || [...document.querySelectorAll('*')].find(e => (e.innerText||'').trim() === 'Rig');

        return {
          isGenerating,
          hasDownload,
          hasRig: !!rigBtn,
          textExcerpt: document.body.innerText.slice(0, 200)
        };
      })()`,
      returnByValue: true
    });

    console.log(`[${attempt * 6}s] Generating: ${res.result.value.isGenerating}, Download: ${res.result.value.hasDownload}, Rig: ${res.result.value.hasRig}`);

    if (!res.result.value.isGenerating && (res.result.value.hasDownload || attempt > 5)) {
      // Check if 3D mesh is loaded
      console.log('Generation finished or changed state!');
      finished = true;
      break;
    }
  }

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_generated_done.png', Buffer.from(shot.data, 'base64'));

  ws.close();
}

waitDone().catch(console.error);
