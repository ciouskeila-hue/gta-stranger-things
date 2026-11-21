const fs = require('fs');
(async () => {
  const PORT = 9336;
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

  console.log('Starting polling for 3D model generation...');
  const maxAttempts = 30; // 30 * 10s = 300s (5 minutes)
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    await new Promise(r => setTimeout(r, 10000));

    const status = await send('Runtime.evaluate', {
      expression: `(() => {
        const text = document.body.innerText;
        const isGenerating = text.includes('Generating...');
        const genCountMatch = text.match(/Generating\.\.\.\s*(\d+)s/);
        const cardMatch = [...document.querySelectorAll('*')].find(el => (el.innerText || '').includes('Generating...') && el.innerText.length < 50);

        return {
          isGenerating,
          timerText: genCountMatch ? genCountMatch[0] : (cardMatch ? cardMatch.innerText : null),
          url: location.href
        };
      })()`,
      returnByValue: true
    });

    console.log(`[${attempt * 10}s] Status:`, JSON.stringify(status.result.value));

    if (!status.result.value.isGenerating) {
      console.log('Generation appears complete!');
      break;
    }
  }

  // Capture finished state
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_mesh_ready.png', Buffer.from(shot.data, 'base64'));
  console.log('Saved screenshot to dl/tripo_mesh_ready.png');

  ws.close();
})().catch(console.error);
