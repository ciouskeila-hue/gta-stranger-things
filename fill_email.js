const PORT = 9336;
const addr = process.argv[2] || "mike_kzrdxbjf@euploading.com";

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

  const res = await send('Runtime.evaluate', {
    expression: `(() => {
      const i = document.querySelector('input[type=email]');
      if (!i) return 'no input[type=email]';
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(i, ${JSON.stringify(addr)});
      i.dispatchEvent(new Event('input', { bubbles: true }));
      i.dispatchEvent(new Event('change', { bubbles: true }));
      return 'set value: ' + i.value;
    })()`,
    returnByValue: true
  });
  console.log('typed:', res.result.value);

  await new Promise(r => setTimeout(r, 800));
  const btnRes = await send('Runtime.evaluate', {
    expression: `(() => {
      const btns = [...document.querySelectorAll('button')].filter(b => (b.innerText || '').includes('发送验证码'));
      if (btns[0]) { btns[0].click(); return 'clicked: ' + btns[0].innerText; }
      return 'no btn';
    })()`,
    returnByValue: true
  });
  console.log('btn:', btnRes.result.value);

  ws.close();
})().catch(console.error);