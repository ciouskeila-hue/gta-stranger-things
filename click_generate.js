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

  console.log('Finding and clicking Generate button...');
  const res = await send('Runtime.evaluate', {
    expression: `(() => {
      const btns = [...document.querySelectorAll('button')];
      const genBtn = btns.find(b => (b.innerText || '').includes('Generate') && (b.innerText || '').includes('55'));
      if (!genBtn) {
        return { success: false, reason: 'Button not found' };
      }
      genBtn.click();
      return { success: true, text: genBtn.innerText };
    })()`,
    returnByValue: true
  });
  console.log('Click result:', res.result.value);

  // Wait 4 seconds to observe navigation or state change
  await new Promise(r => setTimeout(r, 4000));

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_generating_s1.png', Buffer.from(shot.data, 'base64'));

  const curUrl = await send('Runtime.evaluate', { expression: 'location.href', returnByValue: true });
  console.log('Current URL:', curUrl.result.value);

  ws.close();
})().catch(console.error);
