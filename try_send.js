// Click send with a given address and report whether the dialog advanced to
// the code step, plus any API response the page saw.
//   node try_send.js <address> [port]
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
  const reqs = [];
  ws.addEventListener('message', ev => {
    const m = JSON.parse(ev.data);
    if (m.method === 'Network.requestWillBeSent' && /api\.tripo3d|msapi/.test(m.params.request.url)) {
      reqs.push({ id: m.params.requestId, url: m.params.request.url,
                  method: m.params.request.method,
                  body: (m.params.request.postData || '').slice(0, 250) });
    }
    if (m.method === 'Network.responseReceived') {
      const e = reqs.find(r => r.id === m.params.requestId);
      if (e) e.status = m.params.response.status;
    }
  });
  await send('Network.enable');
  await send('Runtime.enable');
  const expr = async code => {
    const r = await send('Runtime.evaluate', { expression: code, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 400));
    return r.result.value;
  };

  const clicked = await expr(`(() => {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    const box = [...document.querySelectorAll('input')].find(i => i.type === 'email' && i.getBoundingClientRect().width > 100);
    if (!box) return { ok: false, why: 'no box' };
    setter.call(box, ${JSON.stringify(ADDR)});
    box.dispatchEvent(new Event('input', { bubbles: true }));
    box.dispatchEvent(new Event('change', { bubbles: true }));
    box.focus();
    const r0 = box.getBoundingClientRect();
    const btn = [...document.querySelectorAll('button')].filter(b => b.getBoundingClientRect().width > 100)
      .map(b => ({ b, r: b.getBoundingClientRect() }))
      .filter(o => o.r.top > r0.top && o.r.top < r0.bottom + 160)
      .sort((a, c) => a.r.top - c.r.top)[0];
    if (!btn) return { ok: false, why: 'no button' };
    btn.b.click();
    return { ok: true, clicked: btn.b.innerText.trim() };
  })()`);
  console.log('clicked', JSON.stringify(clicked));
  await new Promise(r => setTimeout(r, 7000));

  const state = await expr(`(() => {
    const t = document.body.innerText.replace(/\\s+/g, ' ');
    const boxes = [...document.querySelectorAll('input')].filter(i => i.getBoundingClientRect().width > 8);
    return { text: t.slice(0, 240), inputs: boxes.map(i => ({ t: i.type, ph: i.placeholder,
             w: Math.round(i.getBoundingClientRect().width) })) };
  })()`);
  console.log('state', JSON.stringify(state, null, 1));
  for (const r of reqs) {
    console.log('\n>>>', r.method, r.status, r.url.slice(0, 100), r.body ? '| req ' + r.body : '');
    try {
      const b = await send('Network.getResponseBody', { requestId: r.id });
      const t = b.base64Encoded ? Buffer.from(b.body, 'base64').toString('utf8') : b.body;
      console.log('    res', t.slice(0, 300));
    } catch { }
  }
  ws.close(); process.exit(0);
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });