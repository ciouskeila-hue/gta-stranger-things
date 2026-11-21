const PORT = 9335;
const fs = require('fs');
(async () => {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find(t => t.type === 'page' && /studio\.tripo3d/.test(t.url));
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const send = (m, p = {}) => new Promise((resolve, reject) => {
    const my = ++id;
    const on = ev => { const j = JSON.parse(ev.data); if (j.id !== my) return; ws.removeEventListener('message', on); j.error ? reject(new Error(JSON.stringify(j.error))) : resolve(j.result); };
    ws.addEventListener('message', on);
    ws.send(JSON.stringify({ id: my, method: m, params: p }));
    setTimeout(() => reject(new Error('timeout')), 40000);
  });
  await send('Runtime.enable'); await send('Page.enable');
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('C:\\Users\\pc\\gta-web\\dl\\tripo_done.png', Buffer.from(shot.data, 'base64'));
  const r = await send('Runtime.evaluate', { expression: `(() => {
    return {
      text: document.body.innerText.slice(0, 1200),
      glbs: performance.getEntriesByType('resource').map(e => e.name).filter(n => /glb|tripo_pbr/i.test(n)).slice(0, 10),
      assetLinks: [...document.querySelectorAll('a[href]')].map(a => a.href).filter(h => /model|asset|asset_id/i.test(h)).slice(0, 15),
      allHrefs: [...document.querySelectorAll('a[href]')].map(a => a.href).slice(0, 25)
    };
  })()`, returnByValue: true });
  console.log(JSON.stringify(r.result.value, null, 1));
  ws.close();
})();
