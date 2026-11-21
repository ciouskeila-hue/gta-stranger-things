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
    out.anchors = [...document.querySelectorAll('a')].map(a => ({ href: a.getAttribute('href'), txt: (a.innerText||'').trim().slice(0,30) })).filter(a=>a.href).slice(0,40);
    out.penIcons = [...document.querySelectorAll('[class*="pen"], [class*="text"]')].filter(e => (e.className||'').toString().includes('i-tripo')).map(e => ({ cls: (e.className||'').toString().slice(0,80), h: Math.round(e.getBoundingClientRect().height) })).slice(0,30);
    // Look for a mode switch: elements whose text mentions 文字 or 文生
    const all = [...document.querySelectorAll('*')].filter(e => e.children.length === 0 && /文字|文生|文本/.test((e.textContent||'')));
    out.textMentions = all.map(e => ({ tag: e.tagName, txt: (e.textContent||'').trim().slice(0,40), cls: (e.className||'').toString().slice(0,100), h: Math.round(e.getBoundingClientRect().height) })).slice(0,20);
    return out;
  })()`, returnByValue: true });
  console.log(JSON.stringify(r.result.value, null, 1));
  ws.close();
})();
