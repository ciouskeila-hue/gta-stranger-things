const fs = require('fs');
const PORT = 9336;

(async () => {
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

  console.log('Navigating to assets page...');
  await send('Page.navigate', { url: 'https://studio.tripo3d.ai/assets' });
  await new Promise(r => setTimeout(r, 5000));

  // Click Mike card (at 176, 500)
  console.log('Clicking Mike card at 176, 500...');
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 176, y: 500, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 176, y: 500, button: 'left', clickCount: 1 });
  await new Promise(r => setTimeout(r, 2000));

  // Find Export button
  const expBtn = await send('Runtime.evaluate', {
    expression: `(() => {
      const btn = [...document.querySelectorAll('button, div')].find(b => (b.innerText||'').trim() === 'Export');
      if (!btn) return null;
      const r = btn.getBoundingClientRect();
      return { text: btn.innerText, x: r.left + r.width/2, y: r.top + r.height/2 };
    })()`,
    returnByValue: true
  });
  console.log('Export button:', JSON.stringify(expBtn.result.value));

  if (expBtn.result.value) {
    const { x, y } = expBtn.result.value;
    console.log(`Clicking Export button at ${x}, ${y}...`);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
    await new Promise(r => setTimeout(r, 1500));
  }

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_export_menu.png', Buffer.from(shot.data, 'base64'));

  ws.close();
})().catch(console.error);
