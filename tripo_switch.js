// Find the 纹理生成 switch and any free-trial path; then price texture-off.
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
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const clickAt = async (x, y) => {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none' });
    await sleep(120);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await sleep(70);
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
    await sleep(1500);
  };
  const cost = async () => ev(`(() => {
    const b = [...document.querySelectorAll('button')].find(x => /^生成\\s*\\d*$/.test((x.innerText || '').trim().replace(/\\n/g, ' ')));
    return b ? (b.innerText || '').replace(/\\s+/g, ' ').trim() : 'no-button';
  })()`);

  await send('Runtime.enable');
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  console.log('cost:', await cost());

  const sw = await ev(`(() => {
    const out = [];
    for (const el of document.querySelectorAll('[role="switch"],input[type="checkbox"],button')) {
      const r = el.getBoundingClientRect();
      if (r.x < 300 || r.width < 10 || r.height < 10) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden') continue;
      // nearest label to the left
      let lab = '';
      let p = el.parentElement;
      for (let i = 0; i < 4 && p; i++, p = p.parentElement) {
        const t = (p.innerText || '').replace(/\\s+/g, ' ').trim();
        if (t && t.length < 60) { lab = t; break; }
      }
      out.push({ tag: el.tagName.toLowerCase(), role: el.getAttribute('role') || '',
                 checked: el.getAttribute('aria-checked') || (el.checked === true ? 'true' : ''),
                 x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2), lab });
    }
    const seen = new Set();
    return out.filter(o => { const k = o.x + ',' + o.y; if (seen.has(k)) return false; seen.add(k); return true; });
  })()`);
  for (const o of (sw || [])) console.log('switch?', JSON.stringify(o));
  ws.close();
  process.exit(0);
})().catch((e) => { console.error('FAIL ' + e.message); process.exit(1); });