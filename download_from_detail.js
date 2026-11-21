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

  // 1. Navigate to 3D model detail page:
  console.log('Navigating to 3d-model page...');
  await send('Page.navigate', { url: 'https://studio.tripo3d.ai/3d-model/f53e4c07-4252-4abc-9471-fea6380cdd02' });
  await new Promise(r => setTimeout(r, 4000));

  // 2. Look for Export button
  const exportBtn = await send('Runtime.evaluate', {
    expression: `(() => {
      const btn = [...document.querySelectorAll('button')].find(b => (b.innerText || '').includes('Export'));
      if (!btn) return null;
      const r = btn.getBoundingClientRect();
      return { text: btn.innerText, left: r.left, top: r.top, width: r.width, height: r.height };
    })()`,
    returnByValue: true
  });
  console.log('Export button on detail page:', JSON.stringify(exportBtn.result.value, null, 2));

  if (exportBtn.result.value) {
    const cx = exportBtn.result.value.left + exportBtn.result.value.width / 2;
    const cy = exportBtn.result.value.top + exportBtn.result.value.height / 2;
    console.log(`Clicking Export at (${cx}, ${cy})...`);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: cx, y: cy, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: cx, y: cy, button: 'left', clickCount: 1 });
    await new Promise(r => setTimeout(r, 2000));

    // Look for dropdown options (GLB, FBX, OBJ)
    const options = await send('Runtime.evaluate', {
      expression: `(() => {
        return [...document.querySelectorAll('*')].map(el => {
          const r = el.getBoundingClientRect();
          return {
            text: (el.innerText || '').trim(),
            tag: el.tagName,
            left: Math.round(r.left),
            top: Math.round(r.top),
            width: Math.round(r.width),
            height: Math.round(r.height)
          };
        }).filter(el => ['GLB', 'FBX', 'OBJ'].includes(el.text) && el.width > 20 && el.height > 15);
      })()`,
      returnByValue: true
    });
    console.log('Export format options:', JSON.stringify(options.result.value, null, 2));

    const glbOpt = options.result.value.find(o => o.text === 'GLB');
    if (glbOpt) {
      const gx = glbOpt.left + glbOpt.width / 2;
      const gy = glbOpt.top + glbOpt.height / 2;
      console.log(`Clicking GLB option at (${gx}, ${gy})...`);
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: gx, y: gy, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: gx, y: gy, button: 'left', clickCount: 1 });
      await new Promise(r => setTimeout(r, 5000));
    }
  }

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_detail_export_try.png', Buffer.from(shot.data, 'base64'));

  ws.close();
})().catch(console.error);
