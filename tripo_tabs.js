// Price every composer tab: 图片 (image->3D), 智能网格, and the model tab's
// texture-off variant. The wallet has 15 credits and the model tab's cheapest
// tier is 40, so the only hope of a free-ish generation is another tab.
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
  const tab = async (label) => {
    const t = await ev(`(() => {
      const el = [...document.querySelectorAll('span,div,button')].find(e =>
        (e.innerText || '').trim() === '${label}' && e.getBoundingClientRect().x < 70
        && e.getBoundingClientRect().height < 40);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) };
    })()`);
    return t;
  };

  await send('Runtime.enable');
  await send('Page.enable');
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });

  for (const name of ['图片', '模型', '智能网格']) {
    const t = await tab(name);
    if (!t) { console.log(name + ': tab not found'); continue; }
    await clickAt(t.x, t.y);
    await sleep(1800);
    console.log(`${name} -> ${await cost()}`);
    const hover = await ev(`(() => {
      const b = [...document.querySelectorAll('button')].find(x => /^生成\\s*\\d*$/.test((x.innerText || '').trim().replace(/\\n/g, ' ')));
      return b && b.disabled ? 'disabled' : 'enabled';
    })()`);
    console.log(`   button ${hover}`);
  }

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('C:\\Users\\pc\\gta-web\\dl\\tripo_tabs.png', Buffer.from(shot.data, 'base64'));
  ws.close();
  process.exit(0);
})().catch((e) => { console.error('FAIL ' + e.message); process.exit(1); });