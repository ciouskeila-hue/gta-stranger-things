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

  // 1. Rig on the left toolbar: x: 25, y: 580
  console.log('Clicking Rig on left toolbar (x: 25, y: 580)...');
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 25, y: 580, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 25, y: 580, button: 'left', clickCount: 1 });
  await new Promise(r => setTimeout(r, 2000));

  // Check the Auto Rig button
  const rigBtn = await send('Runtime.evaluate', {
    expression: `(() => {
      const btn = [...document.querySelectorAll('button')].find(b => (b.innerText || '').includes('Auto Rig'));
      if (!btn) return { found: false };
      const r = btn.getBoundingClientRect();
      return {
        found: true,
        text: btn.innerText,
        disabled: btn.disabled,
        rect: { left: r.left, top: r.top, width: r.width, height: r.height }
      };
    })()`,
    returnByValue: true
  });
  console.log('Rig button on retopo mesh:', JSON.stringify(rigBtn.result.value, null, 2));

  // Click Auto Rig
  if (rigBtn.result.value && rigBtn.result.value.found && !rigBtn.result.value.disabled) {
    const r = rigBtn.result.value.rect;
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    console.log(`Clicking Auto Rig button at (${cx}, ${cy})...`);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: cx, y: cy, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: cx, y: cy, button: 'left', clickCount: 1 });
  } else {
    // If not enabled or already ready, click the purple Export button at (x: 620, y: 960)
    console.log('Clicking bottom purple Export button (x: 620, y: 960)...');
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 620, y: 960, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 620, y: 960, button: 'left', clickCount: 1 });
  }

  await new Promise(r => setTimeout(r, 4000));

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_rig_or_export.png', Buffer.from(shot.data, 'base64'));

  ws.close();
})().catch(console.error);
