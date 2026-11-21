// Use outlook.tw as a disposable mailbox (the domain Tripo's validator accepts).
//   node outlook_browser.js new <outfile>
//   node outlook_browser.js poll <outfile> [waitSecs]
//
// Every call runs in the outlook.tw page itself: the API is captcha-gated for
// anonymous users and the page mints its own session, so node-side fetch does
// not work.
const fs = require('fs');
const PORT = +(process.env.CDP_PORT || 9337);

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function ensureBrowser() {
  try { const v = await fetch(`http://127.0.0.1:${PORT}/json/version`); if (v.ok) return; } catch { }
  const { spawn } = require('child_process');
  const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
  const p = spawn(EDGE, [
    `--remote-debugging-port=${PORT}`,
    '--user-data-dir=C:\\Users\\pc\\gta-web\\edge_mail',
    '--no-first-run', '--no-default-browser-check',
    'https://outlook.tw/',
  ], { detached: true, stdio: 'ignore' });
  p.unref();
  for (let i = 0; i < 40; i++) {
    await sleep(1000);
    try { const v = await fetch(`http://127.0.0.1:${PORT}/json/version`); if (v.ok) return; } catch { }
  }
  throw new Error('browser did not start');
}

// open (or reuse) a tab that is actually on outlook.tw
async function mailTab() {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  let page = list.find(t => t.type === 'page' && /outlook\.tw/.test(t.url));
  if (!page) {
    const created = await (await fetch(`http://127.0.0.1:${PORT}/json/new?https://outlook.tw/`, { method: 'PUT' })).json();
    page = created;
    await sleep(4000);
  }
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
  const expr = async code => {
    const r = await send('Runtime.evaluate', { expression: code, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 500));
    return r.result.value;
  };
  await send('Runtime.enable');
  return { send, expr, close: () => ws.close() };
}

(async () => {
  const cmd = process.argv[2] || 'new';
  await ensureBrowser();
  const c = await mailTab();

  if (cmd === 'new') {
    const made = await c.expr(`(async () => {
      if (location.host !== 'outlook.tw') await new Promise(r => setTimeout(r, 2500));
      const r = await fetch('/api/generate?length=10&domainIndex=0', { credentials: 'include' });
      return { status: r.status, json: await r.json().catch(() => null), host: location.host };
    })()`);
    console.log('generate', JSON.stringify(made).slice(0, 400));
    const addr = made?.json?.email || made?.json?.address;
    if (!addr) throw new Error('no address');
    console.log('ADDRESS', addr);
    fs.writeFileSync(process.argv[3], JSON.stringify(
      { address: addr, port: PORT, created: new Date().toISOString() }, null, 1));
    c.close(); process.exit(0);
  }

  if (cmd === 'poll') {
    const cfg = JSON.parse(fs.readFileSync(process.argv[3], 'utf8'));
    const wait = +(process.argv[4] || 90);
    console.log('polling', cfg.address, 'for', wait, 's');
    const until = Date.now() + wait * 1000;
    while (Date.now() < until) {
      const got = await c.expr(`(async () => {
        const r = await fetch('/api/emails?mailbox=' + encodeURIComponent(${JSON.stringify(cfg.address)}),
          { credentials: 'include' });
        const txt = await r.text();
        return { status: r.status, txt: txt.slice(0, 3000) };
      })()`);
      let list = [];
      try { const j = JSON.parse(got.txt); list = Array.isArray(j) ? j : (j.emails || j.data || []); } catch { }
      if (list.length) {
        console.log('EMAILS', JSON.stringify(list).slice(0, 800));
        const id = list[0].id;
        if (id) {
          const body = await c.expr(`(async () => {
            const r = await fetch('/api/email/' + encodeURIComponent(${JSON.stringify(String(id))}),
              { credentials: 'include' });
            return await r.text();
          })()`);
          console.log('BODY', String(body).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 900));
        }
        c.close(); process.exit(0);
      }
      console.log('  ..', got.status, got.txt.slice(0, 80));
      await sleep(5000);
    }
    console.log('no mail');
    c.close(); process.exit(3);
  }
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });