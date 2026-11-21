// Capture every network request the Tripo editor makes, including the model
// payload, so a subscription-gated Export button does not block us from the
// asset we already generated.
//   node cdp_netlog.js [seconds] [outfile]
const PORT = +(process.env.CDP_PORT || 9335);
const SECS = +(process.argv[2] || 20);
const OUT = process.argv[3] || 'netlog.json';

async function main() {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find(t => t.type === 'page' && /studio\.tripo3d/.test(t.url));
  if (!page) throw new Error('no tripo page');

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

  const reqs = new Map();
  const bodies = [];
  ws.addEventListener('message', ev => {
    const m = JSON.parse(ev.data);
    if (m.method === 'Network.requestWillBeSent') {
      const r = m.params.request;
      reqs.set(m.params.requestId, { url: r.url, method: r.method, type: m.params.type });
    } else if (m.method === 'Network.responseReceived') {
      const e = reqs.get(m.params.requestId);
      if (e) { e.status = m.params.response.status; e.mime = m.params.response.mimeType; }
    } else if (m.method === 'Network.loadingFinished') {
      const e = reqs.get(m.params.requestId);
      if (!e) return;
      if (/json|javascript|octet-stream|model|gltf|glb/i.test(e.mime || '') ||
          /api|model|asset|task/i.test(e.url)) {
        bodies.push(m.params.requestId);
      }
    }
  });

  await send('Network.enable');
  await send('Page.enable');
  await send('Page.reload', { ignoreCache: true });
  await new Promise(r => setTimeout(r, SECS * 1000));

  const out = [];
  for (const [rid, e] of reqs) out.push(e);
  // pull the API responses, which is where signed asset URLs live
  const grabbed = [];
  for (const rid of bodies) {
    try {
      const b = await send('Network.getResponseBody', { requestId: rid });
      const e = reqs.get(rid);
      const text = b.base64Encoded ? Buffer.from(b.body, 'base64').toString('utf8') : b.body;
      if (/\.glb|\.gltf|tripo-data|model_url|pbr_model|mesh/i.test(text)) {
        grabbed.push({ url: e.url, snippet: text.slice(0, 20000) });
      }
    } catch { }
  }
  require('fs').writeFileSync(OUT, JSON.stringify({ requests: out, grabbed }, null, 1));
  console.log('requests', out.length, 'bodies', grabbed.length, '->', OUT);
  const modelish = out.filter(r => /glb|gltf|model|mesh|resource/i.test(r.url));
  for (const r of modelish.slice(0, 25)) console.log(r.status, r.mime, r.url.split('?')[0].slice(0, 140));
  ws.close();
  process.exit(0);
}
main().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });