// Record every XHR/fetch the page makes, so the Studio backend endpoints and
// their payloads can be inspected without guessing URLs.
//   node cdp_net.js <seconds>
const PORT = +(process.env.CDP_PORT || 9335);

async function main() {
  const secs = +(process.argv[2] || 10) * 1000;
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find(t => t.type === 'page' && /tripo3d/.test(t.url));
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });

  const urls = [];
  ws.addEventListener('message', ev => {
    const m = JSON.parse(ev.data);
    if (m.method === 'Network.requestWillBeSent') {
      const r = m.params.request;
      if (/xhr|fetch/i.test(m.params.type)) urls.push(r.method + ' ' + r.url);
    }
  });
  let id = 0;
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const my = ++id;
    const on = ev => {
      const j = JSON.parse(ev.data);
      if (j.id !== my) return;
      ws.removeEventListener('message', on);
      j.error ? reject(new Error(JSON.stringify(j.error))) : resolve(j.result);
    };
    ws.addEventListener('message', on);
    ws.send(JSON.stringify({ id: my, method, params }));
  });
  ws.send(JSON.stringify({ id: ++id, method: 'Network.enable', params: {} }));
  await new Promise(r => setTimeout(r, secs));
  console.log(JSON.stringify([...new Set(urls)], null, 1));
  ws.close();
  process.exit(0);
}
main().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });