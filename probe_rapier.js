// Load the Rapier probe page in the hardware-enabled Edge (9338) and read the result.
const PORT = +(process.argv[2] || 9338);
const URL = process.argv[3] || 'http://127.0.0.1:8080/rapier_probe.html';
(async () => {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  let page = list.find(t => /rapier_probe/.test(t.url)) || list.find(t => t.type === 'page');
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
  await send('Page.enable');
  await send('Page.navigate', { url: URL });
  for (let i = 0; i < 12; i++) {
    await new Promise(r => setTimeout(r, 900));
    const r = await send('Runtime.evaluate', {
      expression: `({ probe: window.__probe || null,
        text: (document.getElementById('out') || {}).textContent || '' })`,
      returnByValue: true,
    });
    const v = r.result.value;
    if (v && v.probe) { console.log(JSON.stringify(v, null, 1)); ws.close(); process.exit(0); }
  }
  const r = await send('Runtime.evaluate', {
    expression: `(document.getElementById('out')||{}).textContent`, returnByValue: true });
  console.log('TIMEOUT', JSON.stringify(r.result.value));
  ws.close(); process.exit(1);
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });