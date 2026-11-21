// The 图片 tab: what does image->3D cost, and can a reference screenshot be
// dropped into it? This is the path the user asked for ("download a screenshot,
// one-click 3D on the web"), so its price decides whether it is possible at all.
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
    await sleep(1600);
  };

  await send('Runtime.enable');
  await send('Page.enable');
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });

  await send('Page.navigate', { url: 'https://studio.tripo3d.ai/zh/workspace/generate' });
  await sleep(15000);

  const tab = await ev(`(() => {
    const el = [...document.querySelectorAll('span,div,button')].find(e =>
      (e.innerText || '').trim() === '图片' && e.getBoundingClientRect().x < 70
      && e.getBoundingClientRect().height < 40);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) };
  })()`);
  console.log('tab:', JSON.stringify(tab));
  if (tab) await clickAt(tab.x, tab.y);
  await sleep(2500);

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('C:\\Users\\pc\\gta-web\\dl\\tripo_img_tab.png', Buffer.from(shot.data, 'base64'));

  const dump = await ev(`(() => {
    const out = [];
    for (const el of document.querySelectorAll('div,span,button,input,label')) {
      const r = el.getBoundingClientRect();
      if (r.x > 480 || r.width < 10 || r.height < 8) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none') continue;
      const t = (el.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 70);
      const tag = el.tagName.toLowerCase();
      if (!t && tag !== 'input') continue;
      out.push({ tag, t, x: Math.round(r.x), y: Math.round(r.y), disabled: el.disabled === true ? true : undefined });
    }
    const seen = new Set();
    return out.filter(o => { const k = o.tag + o.t + '@' + o.y; if (seen.has(k)) return false; seen.add(k); return true; })
              .filter(o => o.y > 380);
  })()`);
  for (const o of (dump || [])) console.log('  ' + JSON.stringify(o));
  ws.close();
  process.exit(0);
})().catch((e) => { console.error('FAIL ' + e.message); process.exit(1); });