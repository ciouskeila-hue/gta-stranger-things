// Screenshot the isolated browser page.
//   node cdp_shot.js <out.png> [port] [urlsubstr]
const fs = require('fs');
const PORT = +(process.argv[3] || 9335);
const SUB = process.argv[4] || 'tripo3d';
const OUT = process.argv[2] || 'shot.png';

async function main() {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find(t => t.type === 'page' && t.url.includes(SUB));
  if (!page) throw new Error('no page');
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
  const r = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(OUT, Buffer.from(r.data, 'base64'));
  console.log('wrote', OUT, page.url.slice(0, 80));
  ws.close(); process.exit(0);
}
main().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });