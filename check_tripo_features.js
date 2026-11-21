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

  // Check 3D Workspace dropdown or studio features
  const features = await send('Runtime.evaluate', {
    expression: `(() => {
      const wsBtn = [...document.querySelectorAll('button, a')].find(b => (b.innerText||'').includes('3D Workspace'));
      const navLinks = [...document.querySelectorAll('header a, header button')].map(e => ({ text: e.innerText.trim(), href: e.href }));
      return { wsBtn: wsBtn ? wsBtn.innerText : null, navLinks };
    })()`,
    returnByValue: true
  });
  console.log('Navigation features:', JSON.stringify(features.result.value, null, 2));

  // Click 3D Workspace dropdown
  const wsBtn = await send('Runtime.evaluate', {
    expression: `(() => {
      const b = [...document.querySelectorAll('button')].find(b => (b.innerText||'').includes('3D Workspace'));
      if (b) { const r = b.getBoundingClientRect(); return { x: r.left + r.width/2, y: r.top + r.height/2 }; }
      return null;
    })()`,
    returnByValue: true
  });

  if (wsBtn.result.value) {
    const { x, y } = wsBtn.result.value;
    console.log(`Clicking 3D Workspace dropdown at ${x}, ${y}...`);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
    await new Promise(r => setTimeout(r, 1500));
  }

  await send('Page.enable');
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  require('fs').writeFileSync('dl/tripo_workspace_menu.png', Buffer.from(shot.data, 'base64'));

  ws.close();
})().catch(console.error);
