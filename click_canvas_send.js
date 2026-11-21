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

  // Exact coordinates of the bright yellow send button: x: 1849, y: 934
  const btn = await send('Runtime.evaluate', {
    expression: `(() => {
      const b = [...document.querySelectorAll('button')].find(el => {
        const bg = window.getComputedStyle(el).backgroundColor;
        const r = el.getBoundingClientRect();
        return r.left > 1800 && r.top > 900;
      });
      if (b) {
        const r = b.getBoundingClientRect();
        return { x: r.left + r.width/2, y: r.top + r.height/2 };
      }
      return { x: 1849, y: 934 };
    })()`,
    returnByValue: true
  });
  console.log('Send button coords:', JSON.stringify(btn.result.value));

  const { x, y } = btn.result.value;
  console.log(`Clicking bright yellow send button at ${x}, ${y}...`);
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });

  // Wait 8s for the AI canvas to process and generate nodes
  console.log('Waiting 8s for AI canvas response...');
  await new Promise(r => setTimeout(r, 8000));

  const pageState = await send('Runtime.evaluate', {
    expression: `(() => {
      const msgs = [...document.querySelectorAll('div, p, span')].filter(el => {
        const r = el.getBoundingClientRect();
        return r.left > 1500 && r.top < 850 && el.innerText && el.innerText.length > 5;
      }).map(e => e.innerText.slice(0, 100));
      return {
        url: location.href,
        recentChat: [...new Set(msgs)].slice(-8)
      };
    })()`,
    returnByValue: true
  });
  console.log('Chat response state:', JSON.stringify(pageState.result.value, null, 2));

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_canvas_after_send.png', Buffer.from(shot.data, 'base64'));

  ws.close();
})().catch(console.error);
