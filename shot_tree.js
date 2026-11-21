// Render tree_view.html in the GPU browser and screenshot it.
//
// /json/new returns before the first navigation commits, so evaluating too
// early lands in about:blank and every probe reads "nothing happened". Wait
// for the load event and poll for the canvas before touching the page.
const fs = require('fs');
const PORT = +(process.argv[2] || 9338);
const MODEL = process.argv[3] || 'assets/models/trees/fir_tree.glb';
const OUT = process.argv[4] || 'dl/tree_view.png';
(async () => {
  const page = await (await fetch(`http://127.0.0.1:${PORT}/json/new?${encodeURIComponent(
    `http://127.0.0.1:8080/tree_view.html?m=${MODEL}`)}`, { method: 'PUT' })).json();
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const waiting = new Map();
  ws.addEventListener('message', ev => {
    const o = JSON.parse(ev.data);
    if (o.id && waiting.has(o.id)) {
      const { resolve, reject } = waiting.get(o.id);
      waiting.delete(o.id);
      o.error ? reject(new Error(JSON.stringify(o.error))) : resolve(o.result);
    }
  });
  const send = (m, p = {}) => new Promise((resolve, reject) => {
    const my = ++id;
    waiting.set(my, { resolve, reject });
    ws.send(JSON.stringify({ id: my, method: m, params: p }));
  });
  const expr = async c => {
    const r = await send('Runtime.evaluate', { expression: c, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) return { __err: JSON.stringify(r.exceptionDetails).slice(0, 900) };
    return r.result.value;
  };
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });

  let last = null;
  for (let i = 0; i < 40; i++) {
    last = await expr(`({
      url: location.href,
      canvas: !!document.querySelector('canvas'),
      done: !!window.__done,
      info: window.__info || null,
      err: window.__err || null,
    })`);
    if (last && last.done) break;
    await new Promise(r => setTimeout(r, 700));
  }
  console.log(JSON.stringify(last, null, 1));
  await new Promise(r => setTimeout(r, 500));
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(OUT, Buffer.from(shot.data, 'base64'));
  console.log('wrote', OUT);
  await fetch(`http://127.0.0.1:${PORT}/json/close/${page.id}`);
  ws.close(); process.exit(0);
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });