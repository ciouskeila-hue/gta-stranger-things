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
  await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: 'C:\\Users\\pc\\gta-web\\dl' });

  // Click Auto Rig 20 button at (x: 100, y: 955)
  console.log('Clicking Auto Rig 20 button at (x: 100, y: 955)...');
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 100, y: 955, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 100, y: 955, button: 'left', clickCount: 1 });

  // Poll for Auto Rigging completion
  console.log('Polling for Auto Rigging progress...');
  for (let i = 1; i <= 30; i++) {
    await new Promise(r => setTimeout(r, 6000));
    const status = await send('Runtime.evaluate', {
      expression: `(() => {
        const text = document.body.innerText;
        const isRigging = text.includes('Rigging') || text.includes('Generating') || text.includes('Processing');
        const hasAnimate = text.includes('Animate') || text.includes('Skeleton');
        return { isRigging, hasAnimate, textSlice: text.slice(0, 300) };
      })()`,
      returnByValue: true
    });
    console.log(`[${i * 6}s] Rigging:`, status.result.value.isRigging);
    if (!status.result.value.isRigging && i > 2) {
      console.log('Auto Rigging complete!');
      break;
    }
  }

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_rigged_done.png', Buffer.from(shot.data, 'base64'));

  ws.close();
})().catch(console.error);
