// Full dump of the right-hand settings panel (纹理/几何), including x > 480,
// looking for a texture on/off switch that would drop the 55-credit price.
const PORT = +(process.env.CDP_PORT || 9335);
const fs = require('fs');

(async () => {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find((t) => t.type === 'page' && /studio\.tripo3d/.test(t.url));
  if (!page) throw new Error('no studio page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const pending = new Map();
  ws.addEventListener('message', (e) => {
    const j = JSON.parse(e.data);
    if (j.id && pending.has(j.id)) {
      const { resolve, reject } = pending.get(j.id);
      pending.delete(j.id);
      if (j.error) reject(new Error(JSON.stringify(j.error)));
      else resolve(j.result);
    }
  });
  const send = (m, p = {}) => new Promise((resolve, reject) => {
    const my = ++id;
    pending.set(my, { resolve, reject });
    ws.send(JSON.stringify({ id: my, method: m, params: p }));
    setTimeout(() => { if (pending.delete(my)) reject(new Error('timeout ' + m)); }, 60000);
  });
  const ev = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error('JS ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
    return r.result.value;
  };

  await send('Runtime.enable');
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });

  const dump = await ev(`(() => {
    const out = [];
    for (const el of document.querySelectorAll('*')) {
      const r = el.getBoundingClientRect();
      if (r.width < 8 || r.height < 6) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none') continue;
      // leaf-ish only: no children with text
      const t = (el.innerText || '').replace(/\\s+/g, ' ').trim();
      if (!t || t.length > 60) continue;
      if (el.querySelector('*') && el.children.length > 0) {
        const kids = [...el.children].map(c => (c.innerText || '').trim()).join('');
        if (kids.length === t.length) continue;
      }
      out.push({ tag: el.tagName.toLowerCase(), t, x: Math.round(r.x), y: Math.round(r.y),
                 checked: el.checked === true ? true : undefined,
                 role: el.getAttribute('role') || undefined,
                 cls: (el.className || '').toString().slice(0, 50) });
    }
    const seen = new Set();
    return out.filter(o => { const k = o.t + '@' + o.y; if (seen.has(k)) return false; seen.add(k); return true; })
              .filter(o => o.x >= 300 && o.x < 700);
  })()`);
  for (const o of (dump || [])) console.log('  ' + JSON.stringify(o));
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('C:\\Users\\pc\\gta-web\\dl\\tripo_right.png', Buffer.from(shot.data, 'base64'));
  ws.close();
  process.exit(0);
})().catch((e) => { console.error('FAIL ' + e.message); process.exit(1); });