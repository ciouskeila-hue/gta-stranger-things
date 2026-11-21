// Correct base: the v2 API lives on api.tripo3d.ai, not the studio origin.
const PORT = +(process.env.CDP_PORT || 9335);

(async () => {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find((t) => t.type === 'page' && /studio\.tripo3d/.test(t.url));
  if (!page) throw new Error('no studio page');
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
    const B = 'https://api.tripo3d.ai';
    const res = {};
    const get = async (u) => {
      const r = await fetch(B + u, { credentials: 'include' });
      let j = null; try { j = await r.json(); } catch (e) { j = 'non-json'; }
      return { status: r.status, body: j && j.data !== undefined ? j.data : j };
    };
    res.payment = await get('/v2/studio/user/profile/payment');
    res.trial = await get('/v2/studio/tally/membership/trial');
    res.prices = await get('/v2/studio/wm-billing/prices/list');
    return res;
  })()`);
  const t = out.trial && out.trial.body;
  console.log('payment wallet:', JSON.stringify(out.payment && out.payment.body && out.payment.body.wallet));
  console.log('trial:', JSON.stringify(t));
  console.log('prices keys:', JSON.stringify(out.prices && out.prices.body && Object.keys(out.prices.body)));
  ws.close();
  process.exit(0);
})().catch((e) => { console.error('FAIL ' + e.message); process.exit(1); });