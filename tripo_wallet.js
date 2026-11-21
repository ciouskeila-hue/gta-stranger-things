// What is in the wallet, and what is already generated?
//
// The studio page sits on /zh/assets right now, so the composer is not mounted
// and the UI probes read nothing. The API is still reachable from inside the
// page (the session cookie travels with the request), so ask it directly: the
// wallet balance, and the asset list with each asset's state and type.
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
    const res = {};
    try {
      const r = await fetch('/v2/studio/user/profile/payment', { credentials: 'include' });
      const j = await r.json();
      res.paymentStatus = r.status;
      res.wallet = j.data && j.data.wallet;
      res.sub = j.data && j.data.subscription;
    } catch (e) { res.paymentErr = String(e); }
    try {
      const r = await fetch('/v2/studio/user/profile', { credentials: 'include' });
      const j = await r.json();
      res.profileKeys = j.data ? Object.keys(j.data) : null;
      res.user = j.data && j.data.user ? { id: j.data.user.id, mail: j.data.user.mail } : null;
      res.plan = j.data && j.data.plan;
    } catch (e) { res.profileErr = String(e); }
    return res;
  })()`);
  console.log(JSON.stringify(out, null, 1));
  ws.close();
  process.exit(0);
})().catch((e) => { console.error('FAIL ' + e.message); process.exit(1); });