const fs = require('fs');
(async () => {
  const PORT = 9336;
  const list = await (await fetch('http://127.0.0.1:' + PORT + '/json/list')).json();
  const page = list.find(t => t.type === 'page' && /rigging/.test(t.url));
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

  // Focus the input box at x: 652, y: 456
  console.log('Focusing input box...');
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 652, y: 456, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 652, y: 456, button: 'left', clickCount: 1 });
  await new Promise(r => setTimeout(r, 200));

  // Type email via CDP insertText
  const email = "mike_kzrdxbjf@euploading.com";
  console.log('Typing email:', email);
  await send('Input.insertText', { text: email });
  await new Promise(r => setTimeout(r, 500));

  // Click Send Code button at x: 652, y: 555
  console.log('Clicking Send Code...');
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 652, y: 555, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 652, y: 555, button: 'left', clickCount: 1 });

  await new Promise(r => setTimeout(r, 4000));

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('C:\\Users\\pc\\gta-web\\dl\\otp_sent_result.png', Buffer.from(shot.data, 'base64'));

  ws.close();
})().catch(console.error);
