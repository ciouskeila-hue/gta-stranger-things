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

  console.log('Clicking the Rig tool on the left toolbar (around x: 25, y: 580)...');
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 25, y: 580, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 25, y: 580, button: 'left', clickCount: 1 });

  await new Promise(r => setTimeout(r, 2000));

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_rig_panel_active.png', Buffer.from(shot.data, 'base64'));

  // Inspect the Rig panel contents and buttons
  const panelInfo = await send('Runtime.evaluate', {
    expression: `(() => {
      const panel = document.querySelector('div[class*="sidebar"], div[class*="panel"], div[class*="generate"]') || document.body;
      const buttons = [...document.querySelectorAll('button')].map(b => {
        const r = b.getBoundingClientRect();
        return {
          text: b.innerText.trim(),
          disabled: b.disabled,
          rect: { left: Math.round(r.left), top: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) }
        };
      }).filter(b => b.rect.left < 350 && b.rect.width > 0);

      return {
        buttons
      };
    })()`,
    returnByValue: true
  });
  console.log('Rig panel buttons:', JSON.stringify(panelInfo.result.value, null, 2));

  ws.close();
})().catch(console.error);
