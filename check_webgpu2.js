// Probe WebGPU on the GPU-enabled Edge instance (port 9338).
const PORT = +(process.argv[2] || 9338);
(async () => {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find(t => t.type === 'page');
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
  const r = await send('Runtime.evaluate', {
    expression: `(async () => {
      const out = { hasGpu: !!navigator.gpu };
      if (!navigator.gpu) return out;
      try {
        const a = await navigator.gpu.requestAdapter();
        if (!a) { out.adapter = null; return out; }
        out.info = a.info ? JSON.parse(JSON.stringify(a.info)) : 'none';
        const d = await a.requestDevice();
        out.device = !!d;
        // draw one clear frame to prove the pipeline actually works
        const c = document.createElement('canvas');
        c.width = c.height = 64;
        const ctx = c.getContext('webgpu');
        const fmt = navigator.gpu.getPreferredCanvasFormat();
        ctx.configure({ device: d, format: fmt, alphaMode: 'opaque' });
        const enc = d.createCommandEncoder();
        const pass = enc.beginRenderPass({
          colorAttachments: [{ view: ctx.getCurrentTexture().createView(),
            clearValue: { r: 0.1, g: 0.6, b: 0.3, a: 1 }, loadOp: 'clear', storeOp: 'store' }],
        });
        pass.end();
        d.queue.submit([enc.finish()]);
        await d.queue.onSubmittedWorkDone();
        out.rendered = true;
      } catch (e) { out.err = String(e); }
      return out;
    })()`,
    returnByValue: true, awaitPromise: true,
  });
  console.log(JSON.stringify(r.result.value ?? r, null, 1));
  ws.close(); process.exit(0);
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });