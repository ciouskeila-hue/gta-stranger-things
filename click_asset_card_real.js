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
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 1955, y: 209, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 1955, y: 209, button: 'left', clickCount: 1 });
  console.log('Dispatched mouse click at (1955, 209)');

  await new Promise(r => setTimeout(r, 4000));

  const checkRig = await send('Runtime.evaluate', {
    expression: `(() => {
      const btn = [...document.querySelectorAll('button')].find(b => (b.innerText || '').includes('Auto Rig'));
      return {
        btnFound: !!btn,
        disabled: btn ? btn.disabled : null,
        className: btn ? btn.className : null
      };
    })()`,
    returnByValue: true
  });
  console.log('Check Auto Rig button:', JSON.stringify(checkRig.result.value, null, 2));

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_card_clicked_real.png', Buffer.from(shot.data, 'base64'));

  ws.close();
})().catch(console.error);
