// Read the GPU renderer + D3D12/Vulkan feature levels from edge://gpu on the
// hardware-enabled instance (port 9338).
const PORT = +(process.argv[2] || 9338);
(async () => {
  await new Promise(r => setTimeout(r, 3500));
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find(t => /gpu/.test(t.url));
  if (!page) throw new Error('no gpu target');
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
    expression: `(() => {
      const root = document.querySelector('info-view');
      const txt = ((root && root.shadowRoot ? root.shadowRoot : document).textContent) || '';
      const grab = re => { const m = txt.match(re); return m ? m[1].replace(/\\s+/g,' ').trim() : null; };
      return {
        gpu0: grab(/GPU0\\s*:\\s*([^\\n]{0,300})/),
        d3d12: grab(/Driver D3D12 feature level\\s*:\\s*([^\\n]{0,60})/),
        vulkan: grab(/Driver Vulkan API version\\s*:\\s*([^\\n]{0,60})/),
        webgpuStatus: grab(/(WebGPU:\\s*[^\\n]{0,80})/),
        webglStatus: grab(/(WebGL:\\s*[^\\n]{0,80})/),
        glRenderer: grab(/GL_RENDERER\\s*:\\s*([^\\n]{0,160})/),
      };
    })()`, returnByValue: true,
  });
  console.log(JSON.stringify(r.result.value ?? r, null, 1));
  ws.close(); process.exit(0);
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });