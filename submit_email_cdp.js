const PORT = 9336;
const addr = process.argv[2];
if (!addr) { console.error('need addr'); process.exit(1); }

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
  const r = await send('Runtime.evaluate', {
    expression: `(() => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      const box = [...document.querySelectorAll('input')].find(i =>
        i.type === 'email' || i.placeholder.includes('邮箱') || i.getBoundingClientRect().width > 100);
      if (!box) return { ok: false, why: 'no input' };
      setter.call(box, ${JSON.stringify(addr)});
      box.dispatchEvent(new Event('input', { bubbles: true }));
      box.dispatchEvent(new Event('change', { bubbles: true }));
      box.focus();
      const btns = [...document.querySelectorAll('button')]
        .filter(b => b.getBoundingClientRect().width > 100);
      const sendBtn = btns.find(b => (b.innerText || '').includes('发送验证码')) || btns[0];
      if (!sendBtn) return { ok: false, why: 'no sendBtn' };
      sendBtn.click();
      return { ok: true, clicked: sendBtn.innerText.trim() };
    })()`,
    returnByValue: true
  });
  console.log(JSON.stringify(r.result.value, null, 2));
  ws.close();
})().catch(console.error);