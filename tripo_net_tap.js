// Click generate while recording every network call and console message.
//
// The click reaches the button (elementFromPoint returns the icon inside it) and
// the counter shows the prompt reached the app, yet no job starts and the credit
// balance does not move. Something between the click handler and the submit
// request is refusing. This tap shows exactly which request is made — or that
// none is — plus any error the app logs, so the next fix is aimed rather than
// guessed.
const PORT = +(process.env.CDP_PORT || 9335);
const fs = require('fs');

(async () => {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find((t) => t.type === 'page' && /studio\.tripo3d/.test(t.url));
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const pending = new Map();
  const events = [];
  ws.addEventListener('message', (ev) => {
    const j = JSON.parse(ev.data);
    if (j.id && pending.has(j.id)) {
      const { resolve, reject } = pending.get(j.id);
      pending.delete(j.id);
      if (j.error) reject(new Error(JSON.stringify(j.error)));
      else resolve(j.result);
      return;
    }
    if (j.method) events.push(j);
  });
  const send = (m, p = {}) => new Promise((resolve, reject) => {
    const my = ++id;
    pending.set(my, { resolve, reject });
    ws.send(JSON.stringify({ id: my, method: m, params: p }));
    setTimeout(() => { if (pending.delete(my)) reject(new Error('timeout ' + m)); }, 40000);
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
  await send('Log.enable');
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await sleep(1500);
  events.length = 0;

  const rect = await ev(`(() => {
    const b = [...document.querySelectorAll('button')]
      .find(x => /^生成\\s*\\d*$/.test((x.innerText || '').trim().replace(/\\n/g, ' ')));
    const r = b.getBoundingClientRect();
    return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) };
  })()`);

  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: rect.x, y: rect.y, button: 'none' });
  await sleep(150);
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: rect.x, y: rect.y, button: 'left', clickCount: 1 });
  await sleep(80);
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: rect.x, y: rect.y, button: 'left', clickCount: 1 });
  await sleep(12000);

  const reqs = events.filter((e) => e.method === 'Network.requestWillBeSent');
  const fails = events.filter((e) => e.method === 'Network.loadingFailed');
  const cons = events.filter((e) => e.method === 'Runtime.consoleAPICalled');
  const errs = events.filter((e) => e.method === 'Runtime.exceptionThrown');
  const logs = events.filter((e) => e.method === 'Log.entryAdded');

  console.log('=== requests (' + reqs.length + ') ===');
  for (const e of reqs) {
    const u = e.params.request.url;
    if (/\.(png|jpg|webp|css|woff2?|svg|ico)/.test(u)) continue;
    console.log(e.params.request.method, u.slice(0, 160),
      e.params.request.postData ? '| POST ' + e.params.request.postData.slice(0, 300) : '');
  }
  console.log('=== failed (' + fails.length + ') ===');
  for (const e of fails) console.log(' ', e.params.errorText, e.params.blockedReason || '');
  console.log('=== console (' + cons.length + ') ===');
  for (const e of cons) {
    const a = e.params.args.map((x) => x.value !== undefined ? x.value : (x.description || x.type)).join(' ');
    console.log(' ', e.params.type, String(a).slice(0, 300));
  }
  console.log('=== exceptions (' + errs.length + ') ===');
  for (const e of errs) console.log(' ', (e.params.exceptionDetails.exception?.description || e.params.exceptionDetails.text || '').slice(0, 400));
  console.log('=== log entries (' + logs.length + ') ===');
  for (const e of logs) console.log(' ', e.params.entry.level, String(e.params.entry.text).slice(0, 300));

  ws.close();
})().catch((e) => { console.error('FAIL ' + e.message); process.exit(1); });