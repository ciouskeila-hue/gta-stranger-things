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
  await send('Network.enable');

  // 1. click 使用邮箱登录
  await send('Runtime.evaluate', {
    expression: `(() => {
      const b = [...document.querySelectorAll('button, div, span')].find(x => (x.innerText || '').includes('使用邮箱登录'));
      if (b) b.click();
    })()`
  });
  await new Promise(r => setTimeout(r, 1500));

  // 2. type email
  const typed = await send('Runtime.evaluate', {
    expression: `(() => {
      const i = document.querySelector('input[type=email]') || document.querySelector('input');
      if (!i) return 'no input';
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(i, ${JSON.stringify(addr)});
      i.dispatchEvent(new Event('input', { bubbles: true }));
      i.dispatchEvent(new Event('change', { bubbles: true }));
      return 'typed: ' + i.value;
    })()`,
    returnByValue: true
  });
  console.log(typed.result.value);

  // 3. listen to network requests
  const requests = [];
  ws.onmessage = ev => {
    const msg = JSON.parse(ev.data);
    if (msg.method === 'Network.requestWillBeSent') {
      requests.push({ url: msg.params.request.url, postData: msg.params.request.postData });
    }
    if (msg.method === 'Network.responseReceived') {
      console.log('response:', msg.params.response.url, msg.params.response.status);
    }
  };

  await new Promise(r => setTimeout(r, 1000));

  // 4. click 发送验证码
  const btn = await send('Runtime.evaluate', {
    expression: `(() => {
      const b = [...document.querySelectorAll('button')].find(x => (x.innerText || '').includes('发送验证码'));
      if (b) { b.click(); return 'clicked: ' + b.innerText; }
      return 'no btn';
    })()`,
    returnByValue: true
  });
  console.log(btn.result.value);

  await new Promise(r => setTimeout(r, 5000));
  console.log('total requests fired:', requests.length);

  await send('Page.enable');
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  require('fs').writeFileSync('dl/tripo_signup_debug.png', Buffer.from(shot.data, 'base64'));

  ws.close();
})().catch(console.error);