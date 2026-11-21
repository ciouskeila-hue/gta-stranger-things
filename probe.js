// Open a URL in a fresh CDP tab, collect console output + page errors, then
// optionally screenshot.   node probe.js <url> [shot.png]
const fs = require('fs');
const PORT = 9222;
const url = process.argv[2];
const shotPath = process.argv[3];

async function main() {
  const nt = await (await fetch(
    `http://127.0.0.1:${PORT}/json/new?${encodeURIComponent(url)}`,
    { method: 'PUT' })).json();

  const ws = new WebSocket(nt.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });

  let id = 0;
  const pending = new Map();
  const logs = [];
  ws.onmessage = ev => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
    if (m.method === 'Runtime.consoleAPICalled') {
      logs.push(`[${m.params.type}] ` +
        m.params.args.map(a => a.value !== undefined ? String(a.value)
          : (a.description || a.type)).join(' '));
    } else if (m.method === 'Runtime.exceptionThrown') {
      const d = m.params.exceptionDetails;
      logs.push('[EXCEPTION] ' + (d.exception?.description || d.text) +
        ' @' + (d.url || '') + ':' + d.lineNumber);
    } else if (m.method === 'Log.entryAdded') {
      logs.push(`[log:${m.params.entry.level}] ${m.params.entry.text}`);
    }
  };
  const send = (method, params = {}) => new Promise(r => {
    const i = ++id; pending.set(i, r);
    ws.send(JSON.stringify({ id: i, method, params }));
  });

  await send('Runtime.enable');
  await send('Log.enable');
  await send('Page.enable');
  await send('Page.navigate', { url });

  await new Promise(r => setTimeout(r, 14000));

  const probe = await send('Runtime.evaluate', {
    expression: `JSON.stringify({
      ready: document.readyState,
      canvas: !!document.querySelector('canvas'),
      loading: document.querySelector('#loading')?.className || null,
      title: document.title
    })`, returnByValue: true,
  });
  console.log('STATE ' + probe.result.result.value);
  console.log('--- console ---');
  console.log(logs.length ? logs.join('\n') : '(none)');

  if (shotPath) {
    const s = await send('Page.captureScreenshot', { format: 'png' });
    if (s.result && s.result.data) {
      fs.writeFileSync(shotPath, Buffer.from(s.result.data, 'base64'));
      console.log('wrote ' + shotPath);
    }
  }
  ws.close();
  await fetch(`http://127.0.0.1:${PORT}/json/close/${nt.id}`);
}
main().catch(e => { console.error('FAIL', e.message); process.exit(1); });