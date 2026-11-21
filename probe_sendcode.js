// Click "send code" with a given address and capture the API response, so the
// rejection rule (bad domain vs rate limit vs captcha) is visible rather than
// guessed at.
//   node probe_sendcode.js <address> [port]
const PORT = +(process.argv[3] || 9336);
const ADDR = process.argv[2];

(async () => {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find(t => t.type === 'page' && /tripo3d/.test(t.url));
  if (!page) throw new Error('no tripo page');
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
    setTimeout(() => reject(new Error('timeout ' + method)), 60000);
  });

  const posts = [];
  ws.addEventListener('message', ev => {
    const m = JSON.parse(ev.data);
    if (m.method === 'Network.requestWillBeSent') {
      posts.push({ id: m.params.requestId, url: m.params.request.url,
                   method: m.params.request.method,
                   body: (m.params.request.postData || '').slice(0, 300) });
    }
    if (m.method === 'Network.responseReceived') {
      const e = posts.find(p => p.id === m.params.requestId);
      if (e) { e.status = m.params.response.status; }
    }
  });
  await send('Network.enable');
  await send('Runtime.enable');

  const r = await send('Runtime.evaluate', {
    expression: `(() => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      const box = [...document.querySelectorAll('input')].find(i =>
        i.type === 'email' && i.getBoundingClientRect().width > 100);
      if (!box) return { ok: false, why: 'no email box' };
      setter.call(box, ${JSON.stringify(ADDR)});
      box.dispatchEvent(new Event('input', { bubbles: true }));
      box.dispatchEvent(new Event('change', { bubbles: true }));
      box.focus();
      const btns = [...document.querySelectorAll('button')].filter(b => b.getBoundingClientRect().width > 100);
      const r0 = box.getBoundingClientRect();
      const near = btns.map(b => ({ b, r: b.getBoundingClientRect() }))
        .filter(o => o.r.top > r0.top && o.r.top < r0.bottom + 160)
        .sort((a, c) => a.r.top - c.r.top)[0];
      if (!near) return { ok: false, why: 'no button' };
      near.b.click();
      return { ok: true, clicked: (near.b.innerText || '').trim() };
    })()`,
    returnByValue: true,
  });
  console.log('clicked', JSON.stringify(r.result.value));
  await new Promise(s => setTimeout(s, 6000));

  const api = posts.filter(p => /api\.tripo3d|msapi|auth/i.test(p.url));
  for (const p of api) {
    console.log('\n>>>', p.method, p.status, p.url.slice(0, 120));
    if (p.body) console.log('    req', p.body.slice(0, 200));
    try {
      const b = await send('Network.getResponseBody', { requestId: p.id });
      const t = b.base64Encoded ? Buffer.from(b.body, 'base64').toString('utf8') : b.body;
      console.log('    res', t.slice(0, 400));
    } catch { }
  }
  ws.close(); process.exit(0);
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });