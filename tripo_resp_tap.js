// Click generate and print the SERVER'S ANSWER to text_to_model.
//
// The request goes out (POST /v2/studio/operation/text_to_model with a full,
// well-formed body) but the balance never drops and no asset appears. So the
// server is rejecting it, and the UI is swallowing the reason. Capture the
// response body plus the status code and any error payload.
const PORT = +(process.env.CDP_PORT || 9335);

(async () => {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find((t) => t.type === 'page' && /studio\.tripo3d/.test(t.url));
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });

  let id = 0;
  const pending = new Map();
  const reqs = new Map();
  const done = [];
  ws.addEventListener('message', (e) => {
    const j = JSON.parse(e.data);
    if (j.id && pending.has(j.id)) {
      const { resolve, reject } = pending.get(j.id);
      pending.delete(j.id);
      if (j.error) reject(new Error(JSON.stringify(j.error)));
      else resolve(j.result);
      return;
    }
    if (j.method === 'Network.requestWillBeSent') {
      const u = j.params.request.url;
      if (/tripo3d\.ai\/v2\//.test(u)) reqs.set(j.params.requestId, { url: u, post: j.params.request.postData });
    }
    if (j.method === 'Network.responseReceived' && reqs.has(j.params.requestId)) {
      reqs.get(j.params.requestId).status = j.params.response.status;
    }
    if (j.method === 'Network.loadingFinished' && reqs.has(j.params.requestId)) {
      done.push(j.params.requestId);
    }
  });
  const send = (m, p = {}) => new Promise((resolve, reject) => {
    const my = ++id;
    pending.set(my, { resolve, reject });
    ws.send(JSON.stringify({ id: my, method: m, params: p }));
    setTimeout(() => { if (pending.delete(my)) reject(new Error('timeout ' + m)); }, 60000);
  });
  const ev = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error('JS ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
    return r.result.value;
  };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  async function clickAt(x, y) {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none' });
    await sleep(120);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await sleep(70);
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  }

  await send('Runtime.enable');
  await send('Page.enable');
  await send('Network.enable');
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });

  // Unblock modals.
  for (let i = 0; i < 5; i++) {
    const pe = await ev(`getComputedStyle(document.body).pointerEvents`);
    if (pe !== 'none') break;
    const c = await ev(`(() => {
      for (const el of document.querySelectorAll('div')) {
        const st = getComputedStyle(el);
        if (st.position !== 'fixed' || st.display === 'none') continue;
        const r = el.getBoundingClientRect();
        if (r.width < 200) continue;
        const b = [...el.querySelectorAll('button')].find(x => x.querySelector('[class*="i-tripo:close"]'));
        if (!b) continue;
        const br = b.getBoundingClientRect();
        return { x: Math.round(br.x + br.width / 2), y: Math.round(br.y + br.height / 2) };
      }
      return null;
    })()`);
    if (!c) break;
    await clickAt(c.x, c.y);
    await sleep(1400);
  }

  const btn = await ev(`(() => {
    const b = [...document.querySelectorAll('button')].find(x => /^生成\\s*\\d*$/.test((x.innerText || '').trim().replace(/\\n/g, ' ')));
    const r = b.getBoundingClientRect();
    return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2), pe: getComputedStyle(b).pointerEvents };
  })()`);
  console.log('button:', JSON.stringify(btn));
  if (btn.pe !== 'auto') { console.log('still inert'); ws.close(); return; }

  await clickAt(btn.x, btn.y);
  console.log('clicked');
  await sleep(15000);

  for (const [rid, info] of reqs) {
    let body = null;
    try {
      const rb = await send('Network.getResponseBody', { requestId: rid });
      body = rb.base64Encoded ? Buffer.from(rb.body, 'base64').toString('utf8') : rb.body;
    } catch (e) {
      body = '(body unavailable: ' + e.message + ')';
    }
    console.log('\n--- ' + (info.status || '?') + ' ' + info.url);
    if (info.post) console.log('  REQ: ' + String(info.post).slice(0, 400));
    console.log('  RES: ' + String(body).slice(0, 900));
  }
  ws.close();
})().catch((e) => { console.error('FAIL ' + e.message); process.exit(1); });