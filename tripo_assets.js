// Enumerate every model already in the account, with its download URL.
//
// The wallet holds only 15 credits and a detailed generation costs more than
// that (403/code 2010). But the assets panel already lists 8 finished models
// from earlier sessions - those are images of the buildings the user remembers.
// Their GLB is free to download. So: open /zh/assets, capture every /v2/ JSON
// response, and print id / name / created_at / download url for each model.
const PORT = +(process.env.CDP_PORT || 9335);
const fs = require('fs');

(async () => {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find((t) => t.type === 'page' && /studio\.tripo3d/.test(t.url));
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const pending = new Map();
  const reqs = new Map();
  const finished = [];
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
      if (/api\.tripo3d\.ai\/v2\//.test(u) && j.params.request.method === 'GET') {
        reqs.set(j.params.requestId, { url: u });
      }
    }
    if (j.method === 'Network.responseReceived' && reqs.has(j.params.requestId)) {
      reqs.get(j.params.requestId).status = j.params.response.status;
    }
    if (j.method === 'Network.loadingFinished' && reqs.has(j.params.requestId)) {
      finished.push(j.params.requestId);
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
  await sleep(14000);

  // scroll the grid so lazy content loads, then scroll back
  await ev(`(async () => {
    const sc = [...document.querySelectorAll('*')].filter(e => e.scrollHeight > e.clientHeight + 100 && e.clientHeight > 200);
    for (const s of sc) { s.scrollTop = s.scrollHeight; await new Promise(r => setTimeout(r, 900)); s.scrollTop = 0; }
    return sc.length;
  })()`);
  await sleep(4000);

  const dump = [];
  for (const rid of finished) {
    const info = reqs.get(rid);
    if (!info || info.status !== 200) continue;
    let body;
    try {
      const rb = await send('Network.getResponseBody', { requestId: rid });
      body = rb.base64Encoded ? Buffer.from(rb.body, 'base64').toString('utf8') : rb.body;
    } catch { continue; }
    if (!/task|draft|asset|model|history/i.test(body) || body.length < 200) continue;
    dump.push({ url: info.url, body: body.slice(0, 20000) });
  }
  fs.writeFileSync('C:\\Users\\pc\\gta-web\\dl\\tripo_assets_raw.json', JSON.stringify(dump, null, 1));
  console.log('captured endpoints:', dump.length);
  for (const d of dump) console.log('  ' + d.url.length + 'b ' + d.url.slice(0, 120));
  ws.close();
})().catch((e) => { console.error('FAIL ' + e.message); process.exit(1); });