// Navigate a page in the GPU-enabled Edge to localhost (a secure context, where
// navigator.gpu is exposed) and probe WebGPU there.
const PORT = +(process.argv[2] || 9338);
const URL = process.argv[3] || 'http://127.0.0.1:8080/';
(async () => {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find(t => t.type === 'page');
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
  await new Promise(r => setTimeout(r, 4000));
  const r = await send('Runtime.evaluate', {
    expression: `(async () => {
      const out = { url: location.href, secure: isSecureContext, hasGpu: !!navigator.gpu };
      if (!navigator.gpu) return out;
      try {
        const a = await navigator.gpu.requestAdapter();
        if (!a) { out.adapter = null; return out; }
        out.info = a.info ? JSON.parse(JSON.stringify(a.info)) : 'none';
        out.device = !!(await a.requestDevice());
        out.features = [...a.features].slice(0, 8);
      } catch (e) { out.err = String(e); }
      return out;
    })()`, returnByValue: true, awaitPromise: true,
  });
  console.log(JSON.stringify(r.result.value ?? r, null, 1));
  ws.close(); process.exit(0);
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });