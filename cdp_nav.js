// Navigate the Tripo page to a URL and wait for it to settle.
//   node cdp_nav.js <url> [waitSecs]
const PORT = +(process.env.CDP_PORT || 9335);
const target = process.argv[3] || process.env.CDP_PORT ? process.argv[2] : process.argv[2];
const WAIT = +(process.argv[3] || 8);

async function main() {
  const url = process.argv[2];
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find(t => t.type === 'page' && /tripo3d/.test(t.url));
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
  await send('Page.enable');
  await send('Page.navigate', { url });
  await new Promise(r => setTimeout(r, WAIT * 1000));
  const r = await send('Runtime.evaluate', { expression: 'location.href', returnByValue: true });
  console.log('now at', r.result.value);
  ws.close(); process.exit(0);
}
main().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });