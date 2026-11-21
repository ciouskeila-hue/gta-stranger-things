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

  console.log('Clicking Retopology 35 button...');
  const res = await send('Runtime.evaluate', {
    expression: `(() => {
      const btn = [...document.querySelectorAll('button')].find(b => (b.innerText || '').includes('Retopology') && (b.innerText || '').includes('35'));
      if (!btn) return { clicked: false, error: 'Button not found' };
      btn.click();
      return { clicked: true, text: btn.innerText };
    })()`,
    returnByValue: true
  });
  console.log('Click result:', JSON.stringify(res.result.value, null, 2));

  // Poll for retopology progress
  console.log('Waiting for retopology to complete...');
  for (let i = 1; i <= 30; i++) {
    await new Promise(r => setTimeout(r, 6000));
    const status = await send('Runtime.evaluate', {
      expression: `(() => {
        const text = document.body.innerText;
        const isGenerating = text.includes('Retopologizing') || text.includes('Generating') || text.includes('Processing');
        return { isGenerating, textSlice: text.slice(0, 300) };
      })()`,
      returnByValue: true
    });
    console.log(`[${i * 6}s] Generating:`, status.result.value.isGenerating);
    if (!status.result.value.isGenerating && i > 2) {
      console.log('Retopology finished!');
      break;
    }
  }

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_retopo_done.png', Buffer.from(shot.data, 'base64'));

  ws.close();
})().catch(console.error);
