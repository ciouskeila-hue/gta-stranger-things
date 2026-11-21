// Find Tripo's email validation rule in its client bundle.
// It rejects before any request is made, so the blocklist must be in the JS.
const PORT = +(process.env.CDP_PORT || 9336);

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
  await send('Runtime.enable');
  const expr = async code => {
    const r = await send('Runtime.evaluate', { expression: code, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 400));
    return r.result.value;
  };

  // pull every loaded script and search it for disposable-domain markers
  const hits = await expr(`(async () => {
    const urls = performance.getEntriesByType('resource')
      .map(e => e.name).filter(u => /\\.js(\\?|$)/.test(u));
    const out = [];
    for (const u of urls) {
      try {
        const t = await (await fetch(u)).text();
        const probes = ['guerrillamail', 'mailinator', 'temp-mail', '10minutemail',
                        'yopmail', 'outlook.tw', 'disposable', 'blockedDomain',
                        'invalid email', '有效的电子邮箱'];
        const found = probes.filter(p => t.toLowerCase().includes(p.toLowerCase()));
        if (found.length) out.push({ u: u.split('/').pop().slice(0, 60), found });
      } catch {}
    }
    return out;
  })()`);
  console.log(JSON.stringify(hits, null, 1));
  ws.close(); process.exit(0);
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });