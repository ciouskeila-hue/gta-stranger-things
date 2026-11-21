// Capture every network request fired when Tripo's "send code" is clicked.
//   node capture_send.js <address> [port]
const PORT = +(process.argv[3] || 9336);
const ADDR = process.argv[2];

(async () => {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find(t => t.type === 'page' && /tripo3d/.test(t.url));
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const my = ++id;
    const on = ev => {
      const m = JSON.parse(ev.data);
      if (m.id !== my) return;
      ws.removeEventListener('message', on);
      m.error ? reject(new Error(JSON.stringify(m.error))) : resolve(m.result);
    };
    ws.addEventListener('message', on);
    ws.send(JSON.stringify({ id: my, method, params }));
  });
  const posts = [];
  ws.addEventListener('message', ev => {
    const m = JSON.parse(ev.data);
    if (m.method === 'Network.requestWillBeSent') {
      const r = m.params.request;
      if (r.method === 'POST' || /auth|code|login|verify/i.test(r.url)) {
        posts.push({ id: m.params.requestId, url: r.url, method: r.method,
                     body: (r.postData || '').slice(0, 300) });
      }
    } else if (m.method === 'Network.responseReceived') {
      const e = posts.find(p => p.id === m.params.requestId);
      if (e) { e.status = m.params.response.status; }
    }
  });
  await send('Network.enable');
  await send('Runtime.enable');
  const expr = async code => {
    const r = await send('Runtime.evaluate', { expression: code, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 400));
    return r.result.value;
  };

  // reopen dialog if needed
  const opened = await expr(`(() => {
    const has = [...document.querySelectorAll('input')].some(i => i.type === 'email' && i.getBoundingClientRect().width > 100);
    if (has) return 'already open';
    const b = [...document.querySelectorAll('button')].find(x => /注册\\/登录/.test(x.innerText || ''));
    if (b) b.click();
    return b ? 'reopened' : 'no button';
  })()`);
  console.log('dialog', opened);
  await new Promise(r => setTimeout(r, 2500));
  await expr(`(() => { const b = [...document.querySelectorAll('button')].find(x => /使用邮箱登录/.test(x.innerText || '')); if (b) b.click(); })()`);
  await new Promise(r => setTimeout(r, 2000));

  const clicked = await expr(`(() => {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    const boxes = [...document.querySelectorAll('input')].filter(i => i.type === 'email' && i.getBoundingClientRect().width > 100);
    const box = boxes[boxes.length - 1];
    if (!box) return { ok: false };
    setter.call(box, ${JSON.stringify(ADDR)});
    box.dispatchEvent(new Event('input', { bubbles: true }));
    box.dispatchEvent(new Event('change', { bubbles: true }));
    box.focus();
    const r0 = box.getBoundingClientRect();
    const near = [...document.querySelectorAll('button')].filter(b => b.getBoundingClientRect().width > 100)
      .map(b => ({ b, r: b.getBoundingClientRect() }))
      .filter(o => o.r.top > r0.top && o.r.top < r0.bottom + 200)
      .sort((a, c) => a.r.top - c.r.top)[0];
    if (!near) return { ok: false, why: 'no button' };
    near.b.click();
    return { ok: true, clicked: near.b.innerText.trim(), value: box.value };
  })()`);
  console.log('clicked', JSON.stringify(clicked));
  await new Promise(r => setTimeout(r, 8000));

  for (const p of posts) {
    console.log('\n>>>', p.method, p.status ?? '-', p.url.slice(0, 130));
    if (p.body) console.log('    req', p.body.replace(/\s+/g, ' ').slice(0, 220));
    try {
      const b = await send('Network.getResponseBody', { requestId: p.id });
      const t = b.base64Encoded ? Buffer.from(b.body, 'base64').toString('utf8') : b.body;
      console.log('    res', t.replace(/\s+/g, ' ').slice(0, 350));
    } catch { }
  }
  ws.close(); process.exit(0);
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });