// Generic CDP helper against the isolated Tripo browser.
//   node cdp_page.js --port 9336 --url <substr> --nav <url> [--wait N]
//   node cdp_page.js --port 9336 --url <substr> --eval <expr>   (prints JSON)
//   node cdp_page.js --port 9336 --url <substr> --evalfile x.js  (file's LAST value)
// Keeps the expression in a file when it contains quotes/semicolons: PowerShell
// mangles inline JS far too easily.
const fs = require('fs');

function arg(name, def) {
  const i = process.argv.indexOf('--' + name);
  return i > 0 ? process.argv[i + 1] : def;
}
const PORT = +(arg('port', 9335));
const URLSUB = arg('url', 'tripo3d');
const NAV = arg('nav');
const WAIT = +(arg('wait', 8));
const EXPR = arg('eval');
const EXPRFILE = arg('evalfile');

async function main() {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find(t => t.type === 'page' && t.url.includes(URLSUB));
  if (!page) throw new Error(`no page matching ${URLSUB} on ${PORT}: ` +
    list.filter(t => t.type === 'page').map(t => t.url).join(' | '));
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
    setTimeout(() => reject(new Error('timeout ' + method)), 120000);
  });

  await send('Runtime.enable');
  if (NAV) {
    await send('Page.enable');
    await send('Page.navigate', { url: NAV });
    await new Promise(r => setTimeout(r, WAIT * 1000));
  }
  if (EXPRFILE) {
    const code = fs.readFileSync(EXPRFILE, 'utf8');
    const r = await send('Runtime.evaluate', {
      expression: code, returnByValue: true, awaitPromise: true,
    });
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 600));
    console.log(JSON.stringify(r.result.value, null, 1));
  } else if (EXPR) {
    const r = await send('Runtime.evaluate', { expression: EXPR, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 600));
    console.log(JSON.stringify(r.result.value, null, 1));
  }
  ws.close(); process.exit(0);
}
main().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });