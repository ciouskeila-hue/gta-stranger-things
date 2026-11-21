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

  // get input and button coords
  const coords = await send('Runtime.evaluate', {
    expression: `(() => {
      const input = document.querySelector('input');
      const btn = [...document.querySelectorAll('button')].find(b => (b.innerText || '').includes('发送验证码'));
      const ir = input ? input.getBoundingClientRect() : null;
      const br = btn ? btn.getBoundingClientRect() : null;
      return {
        input: ir ? { x: ir.x + ir.width/2, y: ir.y + ir.height/2 } : null,
        btn: br ? { x: br.x + br.width/2, y: br.y + br.height/2 } : null
      };
    })()`,
    returnByValue: true
  });
  console.log('coords:', JSON.stringify(coords.result.value));

  const { input, btn } = coords.result.value;
  if (!input || !btn) { console.log('missing elements'); return; }

  // 1. click input
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: input.x, y: input.y, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: input.x, y: input.y, button: 'left', clickCount: 1 });
  await new Promise(r => setTimeout(r, 200));

  // 2. type text
  await send('Input.insertText', { text: addr });
  await new Promise(r => setTimeout(r, 600));

  // 3. click send code
  console.log('clicking send code...');
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: btn.x, y: btn.y, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: btn.x, y: btn.y, button: 'left', clickCount: 1 });

  await new Promise(r => setTimeout(r, 3000));
  await send('Page.enable');
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  require('fs').writeFileSync('dl/tripo_signup_debug.png', Buffer.from(shot.data, 'base64'));

  ws.close();
})().catch(console.error);