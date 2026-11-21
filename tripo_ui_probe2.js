const PORT = 9335;
(async () => {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find(t => t.type === 'page' && /studio\.tripo3d/.test(t.url));
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const send = (m, p = {}) => new Promise((resolve, reject) => {
    const my = ++id;
    const on = ev => { const j = JSON.parse(ev.data); if (j.id !== my) return; ws.removeEventListener('message', on); j.error ? reject(new Error(JSON.stringify(j.error))) : resolve(j.result); };
    ws.addEventListener('message', on);
    ws.send(JSON.stringify({ id: my, method: m, params: p }));
    setTimeout(() => reject(new Error('timeout')), 30000);
  });
  await send('Runtime.enable');
  const r = await send('Runtime.evaluate', { expression: `(() => {
    const out = {};
    // anything with role=textbox or aria multiline
    out.roleTextbox = [...document.querySelectorAll('[role="textbox"], [aria-multiline], [data-placeholder]')].map(e => ({
      tag: e.tagName, role: e.getAttribute('role'), ph: e.getAttribute('data-placeholder') || e.getAttribute('placeholder') || '',
      h: Math.round(e.getBoundingClientRect().height), w: Math.round(e.getBoundingClientRect().width),
      cls: (e.className||'').toString().slice(0,120)
    }));
    // the 生成 button's neighbourhood
    const gen = [...document.querySelectorAll('button')].find(b => (b.innerText||'').trim() === '生成');
    if (gen) {
      let p = gen.parentElement, depth = 0;
      out.genPath = [];
      while (p && depth < 6) {
        out.genPath.push({ tag: p.tagName, cls: (p.className||'').toString().slice(0,140), h: Math.round(p.getBoundingClientRect().height), w: Math.round(p.getBoundingClientRect().width) });
        p = p.parentElement; depth++;
      }
      // siblings of the gen button
      const par = gen.parentElement;
      out.genSiblings = par ? [...par.children].map(c => ({ tag: c.tagName, cls: (c.className||'').toString().slice(0,120), txt: (c.innerText||'').trim().slice(0,60), h: Math.round(c.getBoundingClientRect().height) })) : [];
    }
    return out;
  })()`, returnByValue: true });
  console.log(JSON.stringify(r.result.value, null, 1));
  ws.close();
})();
