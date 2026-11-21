// Is there a claimable free trial that would raise the balance above 40?
// tally/membership/trial says status=available, duration 86400s, replayed=false.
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
    const get = async (u) => {
      const r = await fetch(u, { credentials: 'include' });
      let j = null; try { j = await r.json(); } catch (e) { j = 'non-json'; }
      return { status: r.status, body: j };
    };
    res.trial = await get('/v2/studio/tally/membership/trial');
    res.team = await get('/v2/studio/team/list');
    // The wallet, via the endpoint the header badge uses.
    for (const u of ['/v2/studio/user/credit', '/v2/studio/user/wallet',
                     '/v2/studio/credit/balance', '/v2/studio/user/profile/payment']) {
      const r = await fetch(u, { credentials: 'include' });
      if (r.status !== 200) { res[u] = r.status; continue; }
      let j = null; try { j = await r.json(); } catch (e) { j = 'non-json'; }
      res[u] = j && j.data ? j.data : j;
    }
    return res;
  })()`);
  console.log(JSON.stringify(out, null, 1));
  ws.close();
  process.exit(0);
})().catch((e) => { console.error('FAIL ' + e.message); process.exit(1); });