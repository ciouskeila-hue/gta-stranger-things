// The asset list is served by POST https://msapi.tripo3d.ai/ms/web/api (an RPC).
// Capture the request payloads and responses so we can learn the exact
// procedure name that lists models, then call it directly for every page of
// results and pull each model's id + download URL.
const PORT = +(process.env.CDP_PORT || 9335);
const fs = require('fs');

(async () => {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find((t) => t.type === 'page' && /studio\.tripo3d/.test(t.url));
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const pending = new Map();
  const hits = [];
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
      const r = j.params.request;
      if (/msapi\.tripo3d\.ai/.test(r.url)) {
        hits.push({ rid: j.params.requestId, url: r.url, method: r.method, post: r.postData || '',
                    headers: r.headers });
      }
    }
    if (j.method === 'Network.responseReceived') {
      const h = hits.find(x => x.rid === j.params.requestId);
      if (h) h.status = j.params.response.status;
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

  await send('Runtime.enable');
  await send('Page.enable');
  await send('Network.enable');
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });

  await send('Page.navigate', { url: 'https://studio.tripo3d.ai/zh/assets' });
  await sleep(15000);
  await ev(`(async () => {
    const sc = [...document.querySelectorAll('*')].filter(e => e.scrollHeight > e.clientHeight + 100 && e.clientHeight > 200);
    for (const s of sc) { s.scrollTop = s.scrollHeight; await new Promise(r => setTimeout(r, 800)); }
    return sc.length;
  })()`);
  await sleep(5000);

  const out = [];
  for (const h of hits) {
    let body = null;
    try {
      const rb = await send('Network.getResponseBody', { requestId: h.rid });
      body = rb.base64Encoded ? Buffer.from(rb.body, 'base64').toString('utf8') : rb.body;
    } catch (e) { body = '(unavailable)'; }
    out.push({ url: h.url, status: h.status, post: h.post.slice(0, 1200), res: String(body).slice(0, 12000) });
  }
  fs.writeFileSync('C:\\Users\\pc\\gta-web\\dl\\tripo_msapi.json', JSON.stringify(out, null, 1));
  console.log('msapi calls:', out.length);
  const seen = new Set();
  for (const o of out) {
    let name = '(non-json)';
    try { const j = JSON.parse(o.post); name = j.procedure || j.method || j.action || JSON.stringify(Object.keys(j)); } catch {}
    if (seen.has(name + o.url)) continue;
    seen.add(name + o.url);
    console.log(`  ${o.status} ${o.url} proc=${name} postLen=${o.post.length} resLen=${o.res.length}`);
    console.log('    POST ' + o.post.replace(/\s+/g, ' ').slice(0, 300));
  }
  ws.close();
})().catch((e) => { console.error('FAIL ' + e.message); process.exit(1); });