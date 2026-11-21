// How many credits does a generation cost? Read the pricing endpoint from
// inside the page (it carries the session), so we learn the exact cost for each
// quality tier and can tell whether any affordable option exists.
const PORT = +(process.env.CDP_PORT || 9335);

(async () => {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find((t) => t.type === 'page' && /studio\.tripo3d/.test(t.url));
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const pending = new Map();
  ws.addEventListener('message', (e) => {
    const j = JSON.parse(e.data);
    if (j.id && pending.has(j.id)) {
      const { resolve, reject } = pending.get(j.id);
      pending.delete(j.id);
      if (j.error) reject(new Error(JSON.stringify(j.error)));
      else resolve(j.result);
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

  await send('Runtime.enable');
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });

  const out = await ev(`(async () => {
    const r = await fetch('/v2/studio/wm-billing/prices/list', {
      method: 'POST', credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ remove_coupon: false }),
    });
    const j = await r.json();
    // keep only the shape we care about
    const flat = [];
    const walk = (v, path) => {
      if (v && typeof v === 'object') {
        if (Array.isArray(v)) v.forEach((x, i) => walk(x, path + '[' + i + ']'));
        else for (const k of Object.keys(v)) walk(v[k], path + '.' + k);
      } else if (typeof v === 'number' && /credit|price|amount|cost/i.test(path)) {
        flat.push(path + ' = ' + v);
      }
    };
    walk(j, '');
    return { status: r.status, flat: flat.slice(0, 60), keys: Object.keys(j.data || j) };
  })()`);
  console.log(JSON.stringify(out, null, 1));

  const pay = await ev(`(async () => {
    const r = await fetch('/v2/studio/user/profile/payment', { credentials: 'include' });
    const j = await r.json();
    return j.data && j.data.wallet;
  })()`);
  console.log('wallet:', JSON.stringify(pay));
  ws.close();
})().catch((e) => { console.error('FAIL ' + e.message); process.exit(1); });