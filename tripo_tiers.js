// List every AI-model tier the composer offers, with its credit cost.
//
// The composer currently sits on "H3.1 - 最高质量" at 55 credits against a
// 15-credit wallet. Click the picker and read each option's own label and any
// price it prints, so the cheapest tier that still makes a usable creature mesh
// is a fact rather than a guess.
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

  await send('Runtime.enable');
  await send('Page.enable');
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });

  const here = await ev('location.href');
  if (!String(here).includes('/workspace/generate')) {
    await send('Page.navigate', { url: 'https://studio.tripo3d.ai/zh/workspace/generate' });
    await sleep(15000);
  }

  // The model picker is the button whose text starts with the current tier name.
  const picker = await ev(`(() => {
    const vis = (el) => { const r = el.getBoundingClientRect();
      return r.width > 4 && r.height > 4 && getComputedStyle(el).visibility !== 'hidden'; };
    const b = [...document.querySelectorAll('button')].filter(vis)
      .find(x => /^(H\\d|v\\d|Tripo|Turbo|标准|高精度)/.test((x.innerText || '').trim()));
    if (!b) return null;
    const r = b.getBoundingClientRect();
    return { text: (b.innerText || '').replace(/\\s+/g, ' ').trim(),
             x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) };
  })()`);
  console.log('picker:', JSON.stringify(picker));
  if (!picker) { console.log(await ev(`document.body.innerText.slice(0,500)`)); process.exit(1); }

  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: picker.x, y: picker.y, button: 'none' });
  await sleep(120);
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: picker.x, y: picker.y, button: 'left', clickCount: 1 });
  await sleep(70);
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: picker.x, y: picker.y, button: 'left', clickCount: 1 });
  await sleep(1800);

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('C:\\Users\\pc\\gta-web\\dl\\tripo_model_picker.png', Buffer.from(shot.data, 'base64'));

  const opts = await ev(`(() => {
    const out = [];
    for (const el of document.querySelectorAll('[role="menuitem"],[role="option"],[role="menuitemradio"],li,div')) {
      const t = (el.innerText || '').replace(/\\s+/g, ' ').trim();
      if (!t || t.length > 90) continue;
      if (!/H\\d\\.\\d|v\\d\\.\\d|Turbo|标准|高精度|质量|积分|credit/i.test(t)) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 80 || r.height < 18) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none') continue;
      out.push({ t, x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2), role: el.getAttribute('role') || '' });
    }
    // dedupe by text, keeping the smallest element (the innermost)
    const seen = new Map();
    for (const o of out) {
      const prev = seen.get(o.t);
      if (!prev) seen.set(o.t, o);
    }
    return [...seen.values()].slice(0, 30);
  })()`);
  console.log('options:');
  for (const o of (opts || [])) console.log('  ' + JSON.stringify(o));
  console.log('\npage text:', String(await ev(`document.body.innerText.replace(/\\n+/g,' | ')`)).slice(0, 1200));
  ws.close();
  process.exit(0);
})().catch((e) => { console.error('FAIL ' + e.message); process.exit(1); });