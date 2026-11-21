// What is actually in the account, and can we still spend credits?
//
// Two facts to establish before spending anything:
//   1. the exact wallet balance (the assets page header showed "8" next to the
//      credit glyph, but that number is the model count in some layouts);
//   2. the shape of the asset list, so the Demogorgon models can be downloaded
//      from the account rather than regenerated.
//
// The page is already sitting on /zh/assets, so this attaches, enables Network
// BEFORE navigating (a reload is what re-fetches the list), and prints every
// non-static response whose body mentions an asset or a balance.
const PORT = +(process.env.CDP_PORT || 9335);
const fs = require('fs');

(async () => {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find((t) => t.type === 'page' && /studio\.tripo3d/.test(t.url));
  if (!page) throw new Error('no studio page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const pending = new Map();
  const hits = new Map();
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
      if (/tripo3d\.ai\//.test(r.url) && !/\.(js|css|png|svg|woff2?|webp|jpg)(\?|$)/.test(r.url)
          && !/_nuxt/.test(r.url)) {
        hits.set(j.params.requestId, { url: r.url, method: r.method, status: 0, body: null });
      }
    }
    if (j.method === 'Network.responseReceived' && hits.has(j.params.requestId)) {
      hits.get(j.params.requestId).status = j.params.response.status;
    }
    if (j.method === 'Network.loadingFinished' && hits.has(j.params.requestId)) {
      const h = hits.get(j.params.requestId);
      send('Network.getResponseBody', { requestId: j.params.requestId }).then((b) => {
        h.body = (b.base64Encoded ? Buffer.from(b.body, 'base64').toString() : b.body);
      }).catch(() => {});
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
  await ev(`(async () => {
    const sc = [...document.querySelectorAll('*')].filter(e => e.scrollHeight > e.clientHeight + 100 && e.clientHeight > 200);
    for (const s of sc) { s.scrollTop = s.scrollHeight; await new Promise(r => setTimeout(r, 700)); }
    return sc.length;
  })()`);
  await sleep(4000);

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('C:\\Users\\pc\\gta-web\\dl\\tripo_assets_now.png', Buffer.from(shot.data, 'base64'));

  const rows = [...hits.values()].filter((h) => h.body && h.body.length > 40);
  console.log(`captured ${rows.length} JSON-ish responses`);
  for (const h of rows) {
    const tag = h.url.replace(/^https:\/\//, '').slice(0, 90);
    let summary = '';
    try {
      const j = JSON.parse(h.body);
      const s = JSON.stringify(j);
      summary = `len=${s.length} `;
      const m = s.match(/"task_?id"\s*:\s*"([^"]+)"/g);
      if (m) summary += `taskIds=${m.length} `;
    } catch (e) { summary = `(not json) ${h.body.slice(0, 60)}`; }
    console.log(`${h.status} ${tag}\n    ${summary}`);
    const file = 'C:\\Users\\pc\\gta-web\\dl\\tripo_tap_' + tag.replace(/[^a-z0-9]+/gi, '_').slice(0, 60) + '.json';
    fs.writeFileSync(file, h.body);
  }
  console.log('\npage text tail:', String(await ev(`document.body.innerText.replace(/\\n+/g,' | ')`)).slice(0, 700));
  ws.close();
  process.exit(0);
})().catch((e) => { console.error('FAIL ' + e.message); process.exit(1); });