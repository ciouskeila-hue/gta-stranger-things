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

  // Exact coordinates of Mike's card: center of first card is x: 176, y: 500
  console.log('Clicking Mike card at 176, 500...');
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 176, y: 500, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 176, y: 500, button: 'left', clickCount: 1 });

  await new Promise(r => setTimeout(r, 4000));

  const pageInfo = await send('Runtime.evaluate', {
    expression: `(() => {
      const btns = [...document.querySelectorAll('button, div, a')].map(b => {
        const t = (b.innerText||'').trim();
        const r = b.getBoundingClientRect();
        return { text: t.slice(0, 30), x: r.left + r.width/2, y: r.top + r.height/2, w: r.width, h: r.height };
      }).filter(b => /Rig|Animate|Download|Export|下载|骨骼|绑定/i.test(b.text));
      return { url: location.href, actionButtons: btns };
    })()`,
    returnByValue: true
  });
  console.log('Action buttons:', JSON.stringify(pageInfo.result.value, null, 2));

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_mike_editor.png', Buffer.from(shot.data, 'base64'));

  ws.close();
})().catch(console.error);
