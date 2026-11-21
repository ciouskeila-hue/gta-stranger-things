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
  await send('Page.enable');
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('C:\\Users\\pc\\gta-web\\dl\\tripo_now.png', Buffer.from(shot.data, 'base64'));
  const r = await send('Runtime.evaluate', { expression: `(() => {
    const b = [...document.querySelectorAll('button')].filter(x => /^生成\\s*\\d*$/.test((x.innerText||'').trim().replace(/\\n/g,' ')));
    const out = [];
    for (const x of b) {
      const r = x.getBoundingClientRect();
      out.push({ label: (x.innerText||'').trim().replace(/\\n/g,' '), d: x.disabled,
        rect: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)],
        vw: innerWidth, vh: innerHeight });
    }
    const ta = [...document.querySelectorAll('textarea')].filter(e => e.getBoundingClientRect().height > 40)[0];
    const tr = ta ? ta.getBoundingClientRect() : null;
    return { buttons: out, ta: tr ? { rect: [Math.round(tr.x), Math.round(tr.y), Math.round(tr.width), Math.round(tr.height)], val: ta.value.length, disabled: ta.disabled, readonly: ta.readOnly } : null };
  })()`, returnByValue: true });
  console.log(JSON.stringify(r.result.value, null, 1));
  ws.close();
})();
