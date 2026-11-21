// Open the "AI 模型" row and enumerate the tiers it offers.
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
    await sleep(900);
  };

  await send('Runtime.enable');
  await send('Page.enable');
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });

  // Target: the row that currently shows H3.1. Prefer clicking its chevron/area.
  const row = await ev(`(() => {
    const el = [...document.querySelectorAll('*')].find(e =>
      e.children.length && /^AI 模型/.test((e.innerText || '').trim()) && e.getBoundingClientRect().height < 90
      && e.getBoundingClientRect().width > 150);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { t: el.innerText.replace(/\\s+/g,' ').trim(), x: Math.round(r.x + r.width - 20),
             y: Math.round(r.y + r.height / 2) };
  })()`);
  console.log('row:', JSON.stringify(row));
  if (!row) { console.log(await ev('document.body.innerText.slice(0,400)')); process.exit(1); }
  await clickAt(row.x, row.y);
  await sleep(1600);

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('C:\\Users\\pc\\gta-web\\dl\\tripo_picker2.png', Buffer.from(shot.data, 'base64'));

  const dump = await ev(`(() => {
    // Every visible leaf-ish text block in the top-right half, where a popover
    // would render, with its own bounding box.
    const out = [];
    for (const el of document.querySelectorAll('div,span,button,li')) {
      const r = el.getBoundingClientRect();
      if (r.width < 20 || r.height < 8) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity === 0) continue;
      if (el.children.length > 2) continue;
      const t = (el.innerText || '').replace(/\\s+/g, ' ').trim();
      if (!t || t.length > 110) continue;
      if (!/H\\d|Turbo|标准|高精度|质量|积分|credits?|\\d+\\s*积分/i.test(t)) continue;
      out.push({ t, x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width) });
    }
    const seen = new Set();
    return out.filter(o => { const k = o.t + '@' + o.y; if (seen.has(k)) return false; seen.add(k); return true; });
  })()`);
  console.log('candidates:');
  for (const o of (dump || [])) console.log('  ' + JSON.stringify(o));
  console.log('\npage text:', String(await ev(`document.body.innerText.replace(/\\n+/g,' | ')`)).slice(0, 1400));
  ws.close();
  process.exit(0);
})().catch((e) => { console.error('FAIL ' + e.message); process.exit(1); });