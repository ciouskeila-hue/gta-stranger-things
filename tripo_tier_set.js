// Select the H3.0 tier and read the resulting cost on the generate button.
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
  const cost = async () => ev(`(() => {
    const b = [...document.querySelectorAll('button')].find(x => /^生成\\s*\\d*$/.test((x.innerText || '').trim().replace(/\\n/g, ' ')));
    return b ? (b.innerText || '').replace(/\\s+/g, ' ').trim() : 'no-button';
  })()`);

  await send('Runtime.enable');
  await send('Page.enable');
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });

  console.log('before:', await cost());

  for (const want of ['H3.0', 'H2.5']) {
    // reopen the picker
    const row = await ev(`(() => {
      const el = [...document.querySelectorAll('*')].find(e =>
        e.children.length && /^AI 模型/.test((e.innerText || '').trim()) && e.getBoundingClientRect().height < 90
        && e.getBoundingClientRect().width > 150);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: Math.round(r.x + r.width - 20), y: Math.round(r.y + r.height / 2) };
    })()`);
    if (!row) throw new Error('no AI model row');
    await clickAt(row.x, row.y);
    await sleep(1200);
    const opt = await ev(`(() => {
      const el = [...document.querySelectorAll('*')].find(e =>
        /^${want}/.test((e.innerText || '').trim()) && e.getBoundingClientRect().height < 40
        && e.getBoundingClientRect().width > 100 && e.getBoundingClientRect().width < 300);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { t: el.innerText.replace(/\\s+/g,' ').trim(), x: Math.round(r.x + 40), y: Math.round(r.y + r.height/2) };
    })()`);
    if (!opt) { console.log(want + ': option not found'); continue; }
    await clickAt(opt.x, opt.y);
    await sleep(1400);
    console.log(want + ' ->', await cost());
  }
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('C:\\Users\\pc\\gta-web\\dl\\tripo_tier_h25.png', Buffer.from(shot.data, 'base64'));
  ws.close();
  process.exit(0);
})().catch((e) => { console.error('FAIL ' + e.message); process.exit(1); });