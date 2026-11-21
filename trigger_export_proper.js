const fs = require('fs');
(async () => {
  const PORT = 9336;
  const list = await (await fetch('http://127.0.0.1:' + PORT + '/json/list')).json();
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
  await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: 'C:\\Users\\pc\\Downloads' });

  // 1. Click bottom purple Export button at (613, 960)
  console.log('1. Clicking bottom purple Export button...');
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 613, y: 960, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 613, y: 960, button: 'left', clickCount: 1 });
  await new Promise(r => setTimeout(r, 1200));

  // 2. Query exact position of the Export button in the dialog
  const btnPos = await send('Runtime.evaluate', {
    expression: "(() => {\n  const all = [...document.querySelectorAll('button')].map(b => {\n    const r = b.getBoundingClientRect();\n    return { text: b.innerText.trim(), x: r.left + r.width/2, y: r.top + r.height/2, w: r.width, h: r.height, cls: b.className };\n  }).filter(b => b.text.includes('Export') && b.y < 930 && b.w > 50);\n  return all;\n})()",
    returnByValue: true
  });
  console.log('Modal export buttons:', JSON.stringify(btnPos.result.value));

  if (btnPos.result.value && btnPos.result.value.length > 0) {
    const target = btnPos.result.value[0];
    console.log('2. Clicking modal export at ' + target.x + ', ' + target.y);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: target.x, y: target.y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: target.x, y: target.y, button: 'left', clickCount: 1 });
  }

  await new Promise(r => setTimeout(r, 5000));
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('C:\\Users\\pc\\gta-web\\dl\\export_click_result.png', Buffer.from(shot.data, 'base64'));

  ws.close();
})().catch(console.error);
