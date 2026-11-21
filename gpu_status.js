// Open chrome://gpu in a new target and extract the WebGPU / D3D12 status lines.
const PORT = +(process.argv[2] || 9222);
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
  await send('Page.navigate', { url: 'chrome://gpu' });
  await new Promise(r => setTimeout(r, 4000));
  const r = await send('Runtime.evaluate', {
    expression: `(() => {
      const txt = document.body.innerText || '';
      const lines = txt.split('\\n').map(s => s.trim()).filter(Boolean);
      const keep = lines.filter(l => /WebGPU|Dawn|D3D12|Vulkan|Graphics Feature Status|WebGL2|Disabled|Software only|unavailable|blocklist/i.test(l));
      return { len: txt.length, lines: keep.slice(0, 40) };
    })()`, returnByValue: true,
  });
  console.log(JSON.stringify(r.result.value ?? r, null, 1));
  ws.close(); process.exit(0);
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });