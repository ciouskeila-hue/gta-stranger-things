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

  console.log('Navigating to /canvas...');
  await send('Page.navigate', { url: 'https://studio.tripo3d.ai/canvas' });
  await new Promise(r => setTimeout(r, 6000));

  const pageInfo = await send('Runtime.evaluate', {
    expression: `(() => {
      return {
        url: location.href,
        buttons: [...document.querySelectorAll('button, [role=button]')].map(b => (b.innerText||'').trim()).filter(Boolean).slice(0, 30),
        inputs: [...document.querySelectorAll('input')].map(i => ({ type: i.type, placeholder: i.placeholder, accept: i.accept }))
      };
    })()`,
    returnByValue: true
  });
  console.log('Canvas info:', JSON.stringify(pageInfo.result.value, null, 2));

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  require('fs').writeFileSync('dl/tripo_canvas.png', Buffer.from(shot.data, 'base64'));

  ws.close();
})().catch(console.error);
