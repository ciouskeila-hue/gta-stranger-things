// What does the composer's 几何与纹理 / 通用设置 panel contain, and does
// turning texture off drop the cost under 15 credits?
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

  // Open the 几何与纹理 section.
  const sec = await ev(`(() => {
    const el = [...document.querySelectorAll('*')].find(e =>
      /^几何与纹理/.test((e.innerText || '').trim()) && e.getBoundingClientRect().width > 100
      && e.getBoundingClientRect().height < 60);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) };
  })()`);
  console.log('section:', JSON.stringify(sec));
  if (sec) await clickAt(sec.x, sec.y);
  await sleep(1200);

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('C:\\Users\\pc\\gta-web\\dl\\tripo_geompanel.png', Buffer.from(shot.data, 'base64'));

  const dump = await ev(`(() => {
    const out = [];
    for (const el of document.querySelectorAll('div,span,button,label,input')) {
      const r = el.getBoundingClientRect();
      if (r.width < 12 || r.height < 8) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity === 0) continue;
      if (r.x > 460) continue;             // left composer only
      const t = (el.innerText || '').replace(/\\s+/g, ' ').trim();
      const tag = el.tagName.toLowerCase() + (el.getAttribute('type') ? ':' + el.getAttribute('type') : '');
      if (!t && tag.indexOf('input') !== 0) continue;
      out.push({ tag, t: t.slice(0, 60), x: Math.round(r.x), y: Math.round(r.y),
                 checked: el.checked === true ? true : undefined,
                 role: el.getAttribute('role') || undefined });
    }
    const seen = new Set();
    return out.filter(o => { const k = o.tag + o.t + '@' + o.y; if (seen.has(k)) return false; seen.add(k); return true; });
  })()`);
  console.log('composer controls:');
  for (const o of (dump || [])) console.log('  ' + JSON.stringify(o));
  ws.close();
  process.exit(0);
})().catch((e) => { console.error('FAIL ' + e.message); process.exit(1); });