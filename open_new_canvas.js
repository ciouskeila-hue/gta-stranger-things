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

  // Click "Create New Canvas" button at x: 204, y: 244
  console.log('Clicking Create New Canvas at 204, 244...');
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 204, y: 244, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 204, y: 244, button: 'left', clickCount: 1 });

  await new Promise(r => setTimeout(r, 6000));

  const canvasState = await send('Runtime.evaluate', {
    expression: `(() => {
      const nodes = [...document.querySelectorAll('*')].map(e => {
        const t = (e.innerText||'').trim();
        const r = e.getBoundingClientRect();
        return { tag: e.tagName, text: t.slice(0, 30), x: r.left + r.width/2, y: r.top + r.height/2, w: r.width, h: r.height };
      }).filter(n => n.w > 20 && n.h > 15 && n.text.length > 0 && n.text.length < 30);
      return { url: location.href, nodes: nodes.slice(0, 30) };
    })()`,
    returnByValue: true
  });
  console.log('Canvas state:', JSON.stringify(canvasState.result.value, null, 2));

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_canvas_editor.png', Buffer.from(shot.data, 'base64'));

  ws.close();
})().catch(console.error);
