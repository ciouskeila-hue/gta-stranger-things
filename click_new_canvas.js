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

  const res = await send('Runtime.evaluate', {
    expression: `(() => {
      const btn = [...document.querySelectorAll('button')].find(b => (b.innerText||'').includes('Create New Canvas'));
      if (btn) {
        btn.click();
        return 'clicked button';
      }
      return 'button not found';
    })()`,
    returnByValue: true
  });
  console.log('Result:', res.result.value);

  await new Promise(r => setTimeout(r, 6000));

  const state = await send('Runtime.evaluate', {
    expression: `(() => {
      return {
        url: location.href,
        title: document.title,
        text: document.body.innerText.slice(0, 300)
      };
    })()`,
    returnByValue: true
  });
  console.log('New state:', JSON.stringify(state.result.value, null, 2));

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_canvas_in.png', Buffer.from(shot.data, 'base64'));

  ws.close();
})().catch(console.error);
