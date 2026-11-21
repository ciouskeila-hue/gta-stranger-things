// Read WebGPU/D3D12 feature status off the already-open edge://gpu target.
const PORT = +(process.argv[2] || 9222);
(async () => {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find(t => /\/\/gpu\//.test(t.url)) || list.find(t => t.type === 'page');
  if (!page) throw new Error('no target');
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
  await new Promise(r => setTimeout(r, 1500));
  const r = await send('Runtime.evaluate', {
    expression: `(() => {
      const root = document.querySelector('info-view');
      const txt = (root ? root.shadowRoot : document).textContent || '';
      const lines = txt.split('\\n').map(s => s.replace(/\\s+/g, ' ').trim()).filter(Boolean);
      const keep = lines.filter(l => /webgpu|dawn|d3d12|vulkan|webgl|graphics feature status|disabled|blocklist|software only|unavailable|nvidia|mx250/i.test(l));
      return { total: lines.length, keep: keep.slice(0, 50) };
    })()`, returnByValue: true,
  });
  console.log(JSON.stringify(r.result.value ?? r, null, 1));
  ws.close(); process.exit(0);
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });