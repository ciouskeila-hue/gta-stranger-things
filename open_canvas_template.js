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

  // Let's find "Multi-View Game Character and Weapon Set" template
  const tmpl = await send('Runtime.evaluate', {
    expression: `(() => {
      const b = [...document.querySelectorAll('button, div')].find(el => (el.innerText || '').includes('Multi-View Game Character'));
      if (!b) return null;
      const r = b.getBoundingClientRect();
      return { text: b.innerText, x: r.left + r.width/2, y: r.top + r.height/2 };
    })()`,
    returnByValue: true
  });
  console.log('Template button:', JSON.stringify(tmpl.result.value));

  if (tmpl.result.value) {
    const { x, y } = tmpl.result.value;
    console.log(`Clicking template at ${x}, ${y}...`);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  }

  await new Promise(r => setTimeout(r, 6000));

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_canvas_template.png', Buffer.from(shot.data, 'base64'));

  const curState = await send('Runtime.evaluate', {
    expression: `(() => {
      return {
        url: location.href,
        textExcerpt: document.body.innerText.slice(0, 300)
      };
    })()`,
    returnByValue: true
  });
  console.log('Template loaded state:', JSON.stringify(curState.result.value, null, 2));

  ws.close();
})().catch(console.error);
