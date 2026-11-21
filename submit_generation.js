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

  // Find close button for Limited-time offer (around x: 742, y: 284)
  console.log('Clicking close icon on Limited-time offer popup at 742, 284...');
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 742, y: 284, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 742, y: 284, button: 'left', clickCount: 1 });
  await new Promise(r => setTimeout(r, 1000));

  // Now find and click Generate button
  const genInfo = await send('Runtime.evaluate', {
    expression: `(() => {
      const b = [...document.querySelectorAll('button')].find(x => (x.innerText||'').includes('Generate') || (x.innerText||'').includes('生成'));
      if (!b) return null;
      const r = b.getBoundingClientRect();
      return { text: b.innerText, x: r.left + r.width/2, y: r.top + r.height/2 };
    })()`,
    returnByValue: true
  });
  console.log('Generate button:', JSON.stringify(genInfo.result.value));

  if (genInfo.result.value) {
    const { x, y } = genInfo.result.value;
    console.log(`Clicking Generate button at ${x}, ${y}...`);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  }

  console.log('Waiting 6s for generation task submission...');
  await new Promise(r => setTimeout(r, 6000));

  const afterState = await send('Runtime.evaluate', {
    expression: `(() => {
      return {
        url: location.href,
        text: document.body.innerText.slice(0, 300)
      };
    })()`,
    returnByValue: true
  });
  console.log('After state:', JSON.stringify(afterState.result.value, null, 2));

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_generating.png', Buffer.from(shot.data, 'base64'));

  ws.close();
})().catch(console.error);
