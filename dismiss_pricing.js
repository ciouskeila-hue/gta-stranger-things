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

  // Press Escape
  console.log('Sending Escape key...');
  await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', windowsVirtualKeyCode: 27, code: 'Escape', key: 'Escape' });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', windowsVirtualKeyCode: 27, code: 'Escape', key: 'Escape' });
  await new Promise(r => setTimeout(r, 1000));

  // Also check if modal still exists or what buttons are in it
  const info = await send('Runtime.evaluate', {
    expression: `(() => {
      const free = [...document.querySelectorAll('*')].find(e => (e.innerText||'').trim() === 'Free');
      const getStarted = [...document.querySelectorAll('button')].find(e => (e.innerText||'').trim() === 'Get Started');
      return {
        hasFree: !!free,
        freeRect: free ? free.getBoundingClientRect() : null,
        hasGetStarted: !!getStarted,
        getStartedRect: getStarted ? getStarted.getBoundingClientRect() : null
      };
    })()`,
    returnByValue: true
  });
  console.log('Pricing info:', JSON.stringify(info.result.value, null, 2));

  // If Escape didn't close it, click outside the modal (e.g. at 50, 50)
  console.log('Clicking outside modal at 50, 50...');
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 50, y: 50, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 50, y: 50, button: 'left', clickCount: 1 });
  await new Promise(r => setTimeout(r, 1500));

  await send('Page.enable');
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  require('fs').writeFileSync('dl/tripo_after_esc.png', Buffer.from(shot.data, 'base64'));

  ws.close();
})().catch(console.error);
