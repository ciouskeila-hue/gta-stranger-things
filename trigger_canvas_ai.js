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

  const btnInfo = await send('Runtime.evaluate', {
    expression: `(() => {
      const btns = [...document.querySelectorAll('button')].map(b => {
        const r = b.getBoundingClientRect();
        return {
          id: b.id,
          className: b.className,
          innerHTML: b.innerHTML.slice(0, 100),
          r: { left: r.left, top: r.top, width: r.width, height: r.height },
          disabled: b.disabled
        };
      }).filter(b => b.r.top > 850 && b.r.left > 1750);
      return btns;
    })()`,
    returnByValue: true
  });
  console.log('Target send button:', JSON.stringify(btnInfo.result.value, null, 2));

  // Focus the input first, then press Enter
  await send('Runtime.evaluate', {
    expression: `(() => {
      const input = document.querySelector('div[contenteditable="true"], textarea');
      if (input) {
        input.focus();
        return 'focused';
      }
      return 'not found';
    })()`
  });

  console.log('Sending Enter key via Input.dispatchKeyEvent...');
  await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', windowsVirtualKeyCode: 13, code: 'Enter', key: 'Enter', text: '\r', unmodifiedText: '\r' });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', windowsVirtualKeyCode: 13, code: 'Enter', key: 'Enter', text: '\r', unmodifiedText: '\r' });

  // Also click the actual DOM element if found
  await send('Runtime.evaluate', {
    expression: `(() => {
      const btn = [...document.querySelectorAll('button')].find(b => {
        const r = b.getBoundingClientRect();
        return r.top > 850 && r.left > 1800;
      });
      if (btn) {
        btn.click();
        return 'clicked DOM button';
      }
      return 'none';
    })()`
  });

  console.log('Waiting 8s for AI canvas workflow graph generation...');
  await new Promise(r => setTimeout(r, 8000));

  await send('Page.enable');
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_canvas_generating_nodes.png', Buffer.from(shot.data, 'base64'));

  ws.close();
})().catch(console.error);
