// Force the page to behave as focused+visible so its rAF loop runs, then
// measure the true frame rate.
const PORT = +(process.argv[2] || 9222);
(async () => {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find(t => t.type === 'page' && /127\.0\.0\.1:8080/.test(t.url));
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
    const r = await send('Runtime.evaluate', { expression: code, returnByValue: true });
    if (r.exceptionDetails) return { __err: JSON.stringify(r.exceptionDetails).slice(0, 400) };
    return r.result.value;
  };
  await send('Runtime.enable');
  for (const m of ['Emulation.setFocusEmulationEnabled']) {
    try { await send(m, { enabled: true }); console.log(m, 'ok'); }
    catch (e) { console.log(m, 'FAIL', e.message); }
  }
  await expr(`window.__f = 0; (function t(){ window.__f++; requestAnimationFrame(t); })();`);
  await new Promise(r => setTimeout(r, 1500));
  console.log(JSON.stringify(await expr(`({ hidden: document.hidden, vis: document.visibilityState, frames: window.__f })`)));
  ws.close(); process.exit(0);
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });