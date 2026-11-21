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

  console.log('Waiting for final seconds of generation...');
  for (let i = 1; i <= 15; i++) {
    await new Promise(r => setTimeout(r, 4000));
    const status = await send('Runtime.evaluate', {
      expression: `(() => {
        const text = document.body.innerText;
        const isGenerating = text.includes('Generating...');
        return { isGenerating, textLen: text.length };
      })()`,
      returnByValue: true
    });
    console.log(`[${i * 4}s] Generating:`, status.result.value.isGenerating);
    if (!status.result.value.isGenerating) {
      console.log('Generation completed!');
      break;
    }
  }

  await new Promise(r => setTimeout(r, 3000));
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_mesh_finished.png', Buffer.from(shot.data, 'base64'));

  ws.close();
})().catch(console.error);
