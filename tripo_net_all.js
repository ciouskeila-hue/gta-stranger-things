// The assets page didn't hit /v2/ GET endpoints for the model list, so the list
// must come from somewhere else (SSR payload, different host, or GraphQL).
// Record EVERY request the page makes while it loads and scrolls.
const PORT = +(process.env.CDP_PORT || 9335);
const fs = require('fs');

(async () => {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find((t) => t.type === 'page' && /studio\.tripo3d/.test(t.url));
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const pending = new Map();
  const all = new Map();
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
      if (/^https?:/.test(r.url) && !/\.(js|css|png|jpg|jpeg|svg|woff2?|webp|ico)(\?|$)/.test(r.url)) {
        all.set(j.params.requestId, { url: r.url, method: r.method, type: j.params.type,
                                       post: (r.postData || '').slice(0, 300) });
      }
    }
    if (j.method === 'Network.responseReceived' && all.has(j.params.requestId)) {
      all.get(j.params.requestId).status = j.params.response.status;
      all.get(j.params.requestId).mime = j.params.response.mimeType;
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
  await sleep(16000);

  const rows = [];
  for (const [rid, v] of all) {
    rows.push(v);
  }
  fs.writeFileSync('C:\\Users\\pc\\gta-web\\dl\\tripo_net_all.json', JSON.stringify(rows, null, 1));
  const interesting = rows.filter(r => /api|graphql|trpc|_next\/data|rsc/i.test(r.url));
  console.log('total', rows.length, 'interesting', interesting.length);
  for (const r of interesting) console.log(`${r.status} ${r.method} ${r.url.slice(0, 150)}`);

  // Also: what does the DOM say the assets are (names, dates, links)?
  const dom = await ev(`(() => {
    const anchors = [...document.querySelectorAll('a[href]')].map(a => ({ h: a.getAttribute('href'),
      t: (a.innerText || '').trim().replace(/\\n+/g, ' ').slice(0, 60) })).filter(a => /workspace|asset|model|draft/.test(a.h));
    return { anchors: anchors.slice(0, 40), text: document.body.innerText.slice(0, 1200) };
  })()`);
  console.log('\nANCHORS:');
  for (const a of dom.anchors) console.log('  ' + a.h + '  ::  ' + a.t);
  console.log('\nTEXT: ' + dom.text.replace(/\n+/g, ' | ').slice(0, 900));
  ws.close();
})().catch((e) => { console.error('FAIL ' + e.message); process.exit(1); });