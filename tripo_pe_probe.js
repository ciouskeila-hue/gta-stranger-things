// Find out which ancestor killed the generate button's pointer events.
//
// The computed style of the button says pointer-events: none, so every real
// mouse click passes through it. The question is whether that is set on the
// button itself (deliberate, e.g. a delegating wrapper) or inherited from a
// parent that was disabled (a real bug on the page), and which element actually
// catches the click instead.
const PORT = +(process.env.CDP_PORT || 9335);

(async () => {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find((t) => t.type === 'page' && /studio\.tripo3d/.test(t.url));
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const pending = new Map();
  ws.addEventListener('message', (ev) => {
    const j = JSON.parse(ev.data);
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
    setTimeout(() => { if (pending.delete(my)) reject(new Error('timeout')); }, 40000);
  });
  const ev = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error('JS ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
    return r.result.value;
  };

  await send('Runtime.enable');

  const out = await ev(`(() => {
    const b = [...document.querySelectorAll('button')]
      .find(x => /^生成\\s*\\d*$/.test((x.innerText || '').trim().replace(/\\n/g, ' ')));
    if (!b) return { err: 'no button' };
    const chain = [];
    let p = b;
    for (let i = 0; i < 12 && p; i++) {
      const cs = getComputedStyle(p);
      chain.push({ i, tag: p.tagName, pe: cs.pointerEvents,
                   cls: (p.className || '').toString().slice(0, 110) });
      p = p.parentElement;
    }
    const r = b.getBoundingClientRect();
    const cx = Math.round(r.x + r.width / 2), cy = Math.round(r.y + r.height / 2);
    const hit = document.elementFromPoint(cx, cy);
    return {
      chain,
      hit: hit ? { tag: hit.tagName, cls: (hit.className || '').toString().slice(0, 110),
                   pe: getComputedStyle(hit).pointerEvents } : null,
      btnTag: b.tagName,
      btnStyleAttr: b.getAttribute('style'),
      // does the button respond to a JS click at all?
      jsClickHandler: !!b.onclick,
    };
  })()`);
  console.log(JSON.stringify(out, null, 1));
  ws.close();
})().catch((e) => { console.error('FAIL ' + e.message); process.exit(1); });