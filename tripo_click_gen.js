// Click the generate button by its own coordinates and report whether a job starts.
//
// Split out from the generator on purpose: closing the upsell and pressing the
// button are two different problems (an inert overlay vs. a framework handler),
// and this script exists so the click can be retried on its own without
// retyping the prompt.
const PORT = +(process.env.CDP_PORT || 9335);
const fs = require('fs');

(async () => {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find((t) => t.type === 'page' && /studio\.tripo3d/.test(t.url));
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const send = (m, p = {}) => new Promise((resolve, reject) => {
    const my = ++id;
    const on = (ev) => {
      const j = JSON.parse(ev.data);
      if (j.id !== my) return;
      ws.removeEventListener('message', on);
      if (j.error) reject(new Error(JSON.stringify(j.error)));
      else resolve(j.result);
    };
    ws.addEventListener('message', on);
    ws.send(JSON.stringify({ id: my, method: m, params: p }));
    setTimeout(() => reject(new Error('timeout ' + m)), 40000);
  });
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });

  const ev = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error('JS ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
    return r.result.value;
  };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  const rect = await ev(`(() => {
    const b = [...document.querySelectorAll('button')]
      .find(x => /^生成\\s*\\d*$/.test((x.innerText || '').trim().replace(/\\n/g, ' ')));
    if (!b) return { ok: false };
    const r = b.getBoundingClientRect();
    return { ok: true, x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2),
             disabled: b.disabled, label: (b.innerText || '').trim().replace(/\\n/g, ' ') };
  })()`);
  console.log('button:', JSON.stringify(rect));
  if (!rect.ok) { ws.close(); process.exit(2); }

  const top = await ev(`(() => {
    const el = document.elementFromPoint(${rect.x}, ${rect.y});
    return el ? { tag: el.tagName, cls: (el.className || '').toString().slice(0, 80),
                  inBtn: !!el.closest('button') } : null;
  })()`);
  console.log('topmost at button:', JSON.stringify(top));

  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: rect.x, y: rect.y, button: 'none' });
  await sleep(150);
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: rect.x, y: rect.y, button: 'left', clickCount: 1 });
  await sleep(80);
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: rect.x, y: rect.y, button: 'left', clickCount: 1 });
  console.log('clicked');

  for (let i = 0; i < 6; i++) {
    await sleep(3000);
    const st = await ev(`(() => ({
      text: document.body.innerText.slice(0, 200).replace(/\\n+/g, ' | '),
      bal: (document.body.innerText.match(/生成\\s*\\n?\\s*(\\d+)/) || [])[1] || null,
      busy: /生成中|排队中|正在生成|任务已提交|预计\\s*\\d+\\s*秒/.test(document.body.innerText),
      modal: !!document.querySelector('[role="dialog"]')
    }))()`);
    console.log(`[${(i + 1) * 3}s]`, JSON.stringify(st));
    if (st.busy) break;
  }

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('C:\\Users\\pc\\gta-web\\dl\\tripo_clicked.png', Buffer.from(shot.data, 'base64'));
  ws.close();
})().catch((e) => { console.error('FAIL ' + e.message); process.exit(1); });