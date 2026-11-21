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

  const elInfo = await send('Runtime.evaluate', {
    expression: `(() => {
      const el = document.elementFromPoint(500, 500);
      const closeEl = document.elementFromPoint(744, 282);
      return {
        at500_500: el ? { tag: el.tagName, class: el.className, html: el.outerHTML.slice(0, 150) } : null,
        at744_282: closeEl ? { tag: closeEl.tagName, class: closeEl.className, html: closeEl.outerHTML.slice(0, 150) } : null
      };
    })()`,
    returnByValue: true
  });
  console.log('Elements from point:', JSON.stringify(elInfo.result.value, null, 2));

  // Let's click at 744, 282 directly via Input.dispatchMouseEvent
  console.log('Clicking 744, 282...');
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 744, y: 282, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 744, y: 282, button: 'left', clickCount: 1 });

  await new Promise(r => setTimeout(r, 1000));

  // Now click Generate button at 976, 458
  console.log('Clicking Generate at 976, 458...');
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 976, y: 458, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 976, y: 458, button: 'left', clickCount: 1 });

  await new Promise(r => setTimeout(r, 4000));

  await send('Page.enable');
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_after_click_points.png', Buffer.from(shot.data, 'base64'));

  ws.close();
})().catch(console.error);
