// What does one text-to-model generation cost, and which tier fits 15 credits?
//
// The wallet holds 15 credits (expiring 2026-12-01) and the account is two days
// old, so the studio's composer is showing its default tier - which earlier
// attempts proved costs more than 15 and 403s with code 2010. This opens the
// generate workspace, dumps the composer's own price text, and enumerates every
// quality/tier chip the composer offers so a cheaper option can be chosen.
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

  await send('Page.navigate', { url: 'https://studio.tripo3d.ai/zh/workspace/generate' });
  await sleep(16000);

  // Dismiss any Radix dialog that leaves the page inert, then look at the composer.
  for (let i = 0; i < 4; i++) {
    const pe = await ev('getComputedStyle(document.body).pointerEvents');
    if (pe !== 'none') break;
    const box = await ev(`(() => {
      for (const el of document.querySelectorAll('div')) {
        const st = getComputedStyle(el);
        if (st.position !== 'fixed' || st.display === 'none') continue;
        const r = el.getBoundingClientRect();
        if (r.width < 200 || r.height < 200) continue;
        const c = [...el.querySelectorAll('button')].find(b => b.querySelector('[class*="i-tripo:close"]'));
        if (!c) continue;
        const cr = c.getBoundingClientRect();
        return { x: Math.round(cr.x + cr.width / 2), y: Math.round(cr.y + cr.height / 2) };
      }
      return null;
    })()`);
    if (!box) break;
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: box.x, y: box.y, button: 'left', clickCount: 1 });
    await sleep(60);
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: box.x, y: box.y, button: 'left', clickCount: 1 });
    await sleep(1600);
  }

  const shot1 = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('C:\\Users\\pc\\gta-web\\dl\\tripo_gen_now.png', Buffer.from(shot1.data, 'base64'));

  const state = await ev(`(() => {
    const vis = (el) => { const r = el.getBoundingClientRect();
      return r.width > 4 && r.height > 4 && getComputedStyle(el).visibility !== 'hidden'; };
    const btns = [...document.querySelectorAll('button')].filter(vis)
      .map(b => (b.innerText || '').replace(/\\s+/g, ' ').trim()).filter(Boolean);
    const txt = document.body.innerText;
    const ta = [...document.querySelectorAll('textarea')].filter(t => t.getBoundingClientRect().height > 40);
    // Anything with a number that could be a price, near the composer.
    const costLines = txt.split('\\n').map(s => s.trim())
      .filter(s => /^(生成|积分|消耗|credits?)/i.test(s) || /生成\\s*\\d+/.test(s));
    return { url: location.href, nTextareas: ta.length,
             buttons: [...new Set(btns)].slice(0, 60),
             costLines: costLines.slice(0, 20),
             head: txt.replace(/\\n+/g, ' | ').slice(0, 900) };
  })()`);
  console.log(JSON.stringify(state, null, 1));
  ws.close();
  process.exit(0);
})().catch((e) => { console.error('FAIL ' + e.message); process.exit(1); });