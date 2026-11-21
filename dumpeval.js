// Evaluate a snippet in the Tripo page and optionally save a big result to disk.
//   node dumpeval.js <outfile> <port> [urlsubstr]
//   node dumpeval.js - <port>          (read snippet from stdin? no: use file)
// The snippet lives in eval_snippet.js so quotes never pass through PowerShell.
const fs = require('fs');
const PORT = +(process.argv[3] || 9336);
const SUB = process.argv[4] || 'tripo3d';
const OUT = process.argv[2];

(async () => {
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
  await send('Runtime.enable');
  const code = fs.readFileSync(process.argv[5] || 'eval_snippet.js', 'utf8');
  const r = await send('Runtime.evaluate', { expression: code, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 600));
  const v = r.result.value;
  const text = typeof v === 'string' ? v : JSON.stringify(v, null, 1);
  if (OUT && OUT !== '-') { fs.writeFileSync(OUT, text); console.log('wrote', OUT, text.length, 'chars'); }
  else console.log(text.slice(0, 4000));
  ws.close(); process.exit(0);
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });