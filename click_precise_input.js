const PORT = 9336;
const addr = "mike_kzrdxbjf@euploading.com";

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
      if (msg.id === my) {
        ws.removeEventListener('message', h);
        msg.error ? rej(msg.error) : res(msg.result);
      }
    };
    ws.addEventListener('message', h);
    ws.send(JSON.stringify({id: my, method: m, params: p}));
  });
  await send('Runtime.enable');

  const info = await send('Runtime.evaluate', {
    expression: `(() => {
      const modal = document.querySelector('[role=dialog]') || document.querySelector('.ant-modal') || document.body;
      const inputs = [...document.querySelectorAll('input')].filter(i => {
        const r = i.getBoundingClientRect();
        return r.width > 100 && r.height > 20 && r.top > 100;
      });
      return inputs.map(i => {
        const r = i.getBoundingClientRect();
        return { tag: i.tagName, type: i.type, placeholder: i.placeholder, val: i.value, x: r.x + r.width/2, y: r.y + r.height/2 };
      });
    })()`,
    returnByValue: true
  });
  console.log('inputs in view:', JSON.stringify(info.result.value, null, 2));

  const target = info.result.value.find(i => i.placeholder.includes('邮箱') || i.type === 'email');
  if (!target) { console.log('no email input found'); return; }

  console.log('clicking email input at', target.x, target.y);
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: target.x, y: target.y, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: target.x, y: target.y, button: 'left', clickCount: 1 });
  await new Promise(r => setTimeout(r, 100));

  // Type characters with insertText
  await send('Input.insertText', { text: addr });
  await new Promise(r => setTimeout(r, 300));

  // click send button
  const btn = await send('Runtime.evaluate', {
    expression: `(() => {
      const b = [...document.querySelectorAll('button')].find(x => (x.innerText || '').includes('发送验证码'));
      if (b) {
        const r = b.getBoundingClientRect();
        return { x: r.x + r.width/2, y: r.y + r.height/2 };
      }
      return null;
    })()`,
    returnByValue: true
  });

  if (btn.result.value) {
    const { x, y } = btn.result.value;
    console.log('clicking send code button at', x, y);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  }

  await new Promise(r => setTimeout(r, 3000));
  await send('Page.enable');
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  require('fs').writeFileSync('dl/tripo_signup_debug.png', Buffer.from(shot.data, 'base64'));

  ws.close();
})().catch(console.error);