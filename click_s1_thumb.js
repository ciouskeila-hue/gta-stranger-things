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

  console.log('Clicking the newly generated Mike S1 thumbnail card at (1955, 209)...');
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 1955, y: 209, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 1955, y: 209, button: 'left', clickCount: 1 });

  await new Promise(r => setTimeout(r, 4000));

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_s1_model_loaded.png', Buffer.from(shot.data, 'base64'));

  const status = await send('Runtime.evaluate', {
    expression: `(() => {
      return {
        url: location.href,
        buttons: [...document.querySelectorAll('button')].map(b => b.innerText.trim()).filter(Boolean)
      };
    })()`,
    returnByValue: true
  });
  console.log('Status after click:', JSON.stringify(status.result.value, null, 2));

  ws.close();
})().catch(console.error);
