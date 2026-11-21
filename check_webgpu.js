// Probe whether this Edge build can actually get a WebGPU adapter + device.
// Flax's Web target renders exclusively through WebGPU, so this gates everything.
const PORT = +(process.argv[2] || 9222);
(async () => {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find(t => t.type === 'page' && /127\.0\.0\.1:8080/.test(t.url)) || list.find(t => t.type === 'page');
  if (!page) throw new Error('no page target');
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
  const r = await send('Runtime.evaluate', {
    expression: `(async () => {
      const out = { hasNavigatorGpu: !!navigator.gpu, userAgent: navigator.userAgent };
      if (!navigator.gpu) return out;
      try {
        const a = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
        if (!a) { out.adapter = null; return out; }
        out.adapter = a.info ? {
          vendor: a.info.vendor, architecture: a.info.architecture,
          device: a.info.device, description: a.info.description,
        } : 'no .info';
        out.features = [...a.features].slice(0, 12);
        out.limits = { maxTextureDimension2D: a.limits.maxTextureDimension2D,
                       maxBufferSize: a.limits.maxBufferSize };
        const d = await a.requestDevice();
        out.device = !!d;
        out.deviceFeatures = [...d.features].slice(0, 12);
      } catch (e) { out.err = String(e); }
      return out;
    })()`,
    returnByValue: true, awaitPromise: true,
  });
  console.log(JSON.stringify(r.result.value ?? r, null, 1));
  ws.close(); process.exit(0);
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });