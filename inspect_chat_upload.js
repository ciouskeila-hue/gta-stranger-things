const fs = require('fs');
const PORT = 9336;

(async () => {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find(t => t.type === 'page' && /canvas/.test(t.url));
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
  await send('DOM.enable');

  // 1. Look for upload button inside the right sidebar (+ icon next to input at bottom right)
  const plusBtn = await send('Runtime.evaluate', {
    expression: `(() => {
      // Find the circular '+' button next to chat input or file input
      const fileInputs = [...document.querySelectorAll('input[type="file"]')];
      const btns = [...document.querySelectorAll('button')].filter(b => {
        const r = b.getBoundingClientRect();
        return r.left > 700 && r.top > 800 && r.width < 50;
      });
      return {
        fileInputs: fileInputs.map(i => ({ id: i.id, accept: i.accept })),
        btns: btns.map(b => {
          const r = b.getBoundingClientRect();
          return { text: b.innerText, x: r.left + r.width/2, y: r.top + r.height/2 };
        })
      };
    })()`,
    returnByValue: true
  });
  console.log('Plus button / inputs in chat:', JSON.stringify(plusBtn.result.value, null, 2));

  // Click the '+' button at bottom right (x: 804, y: 934 on typical 1920x1080)
  const b = plusBtn.result.value.btns[0];
  if (b) {
    console.log(`Clicking + button at ${b.x}, ${b.y}...`);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: b.x, y: b.y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: b.x, y: b.y, button: 'left', clickCount: 1 });
    await new Promise(r => setTimeout(r, 1000));
  }

  // Check if file input is now present or options appeared
  const menu = await send('Runtime.evaluate', {
    expression: `(() => {
      return [...document.querySelectorAll('*')].filter(e => {
        const t = (e.innerText||'').trim();
        const r = e.getBoundingClientRect();
        return r.top > 700 && r.left > 700 && t && t.length < 30;
      }).map(e => e.innerText.trim());
    })()`,
    returnByValue: true
  });
  console.log('Menu after click:', JSON.stringify([...new Set(menu.result.value)]));

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_canvas_plus.png', Buffer.from(shot.data, 'base64'));

  ws.close();
})().catch(console.error);
