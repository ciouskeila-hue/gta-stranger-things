const fs = require('fs');
(async () => {
  const PORT = 9336;
  const list = await (await fetch('http://127.0.0.1:' + PORT + '/json/list')).json();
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

  // Click 'Continue with Email'
  console.log('Clicking Continue with Email...');
  const res = await send('Runtime.evaluate', {
    expression: `(() => {
      const b = [...document.querySelectorAll('button')].find(x => (x.innerText||'').includes('Continue with Email'));
      if (b) { b.click(); return true; }
      return false;
    })()`,
    returnByValue: true
  });
  console.log('Clicked email option:', res.result.value);
  await new Promise(r => setTimeout(r, 1500));

  // Type email
  console.log('Typing email address...');
  await send('Runtime.evaluate', {
    expression: `(() => {
      const i = document.querySelector('input[type=email], input');
      if (i) {
        const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
        s.call(i, 'mike_kzrdxbjf@euploading.com');
        i.dispatchEvent(new Event('input', {bubbles:true}));
        i.dispatchEvent(new Event('change', {bubbles:true}));
        return true;
      }
      return false;
    })()`,
    returnByValue: true
  });
  await new Promise(r => setTimeout(r, 1000));

  // Click Send code
  console.log('Clicking send code button...');
  const sendRes = await send('Runtime.evaluate', {
    expression: `(() => {
      const b = [...document.querySelectorAll('button')].find(x => (x.innerText||'').includes('Send') || (x.innerText||'').includes('发送') || (x.innerText||'').includes('Continue') || (x.innerText||'').includes('继续'));
      if (b) { b.click(); return b.innerText; }
      return null;
    })()`,
    returnByValue: true
  });
  console.log('Clicked send button:', sendRes.result.value);

  await new Promise(r => setTimeout(r, 3000));
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('C:\\Users\\pc\\gta-web\\dl\\after_send_code.png', Buffer.from(shot.data, 'base64'));

  ws.close();
})().catch(console.error);
