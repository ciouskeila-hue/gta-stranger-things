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
      if (msg.id === my) {
        ws.removeEventListener('message', h);
        msg.error ? rej(msg.error) : res(msg.result);
      }
    };
    ws.addEventListener('message', h);
    ws.send(JSON.stringify({id: my, method: m, params: p}));
  });
  await send('Runtime.enable');

  const btnState = await send('Runtime.evaluate', {
    expression: `(() => {
      const btn = [...document.querySelectorAll('button')].find(b => (b.innerText || '').includes('发送验证码'));
      if (!btn) return 'no btn';
      const r = btn.getBoundingClientRect();
      const style = window.getComputedStyle(btn);
      return {
        disabled: btn.disabled,
        className: btn.className,
        cursor: style.cursor,
        opacity: style.opacity,
        pointerEvents: style.pointerEvents,
        x: r.x + r.width/2,
        y: r.y + r.height/2
      };
    })()`,
    returnByValue: true
  });
  console.log('btn state:', JSON.stringify(btnState.result.value, null, 2));

  // Dispatch real Enter key on the input to trigger form submit
  await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', windowsVirtualKeyCode: 13, unmodifiedText: '\r', text: '\r' });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', windowsVirtualKeyCode: 13, unmodifiedText: '\r', text: '\r' });

  // Also click button
  const b = btnState.result.value;
  if (b && !b.disabled) {
    console.log('clicking at', b.x, b.y);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: b.x, y: b.y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: b.x, y: b.y, button: 'left', clickCount: 1 });
  }

  await new Promise(r => setTimeout(r, 4000));
  await send('Page.enable');
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  require('fs').writeFileSync('dl/tripo_signup_debug.png', Buffer.from(shot.data, 'base64'));

  ws.close();
})().catch(console.error);