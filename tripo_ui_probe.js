const PORT = 9335;
(async () => {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find(t => t.type === 'page' && /studio\.tripo3d/.test(t.url));
  if (!page) { console.log('no page'); return; }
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
    out.textareas = [...document.querySelectorAll('textarea')].map(t => ({h: t.getBoundingClientRect().height, w: t.getBoundingClientRect().width, ph: t.placeholder, cls: (t.className||'').toString().slice(0,80)}));
    out.contentedit = [...document.querySelectorAll('[contenteditable="true"]')].map(e => ({tag: e.tagName, h: e.getBoundingClientRect().height, cls: (e.className||'').toString().slice(0,100)}));
    out.inputs = [...document.querySelectorAll('input')].map(i => ({type: i.type, ph: i.placeholder, h: i.getBoundingClientRect().height}));
    out.buttons = [...document.querySelectorAll('button')].map(b => ({t: (b.innerText||'').trim().slice(0,40), d: b.disabled, cls: (b.className||'').toString().slice(0,60)})).filter(b => b.t);
    return out;
  })()`, returnByValue: true });
  console.log(JSON.stringify(r.result.value, null, 1));
  ws.close();
})();
