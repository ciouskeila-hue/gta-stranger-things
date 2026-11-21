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
    // The generate button on this page reads "生成\n55" -> find its container
    const gen = [...document.querySelectorAll('button')].find(b => /生成\\s*55/.test((b.innerText||'').trim()));
    if (!gen) return { err: 'no gen' };
    let p = gen, chain = [];
    for (let i = 0; i < 8 && p; i++) {
      chain.push({ tag: p.tagName, cls: (p.className||'').toString().slice(0,150), h: Math.round(p.getBoundingClientRect().height), w: Math.round(p.getBoundingClientRect().width), childs: p.children.length });
      p = p.parentElement;
    }
    // Siblings within the whole form panel
    const panel = gen.closest('div[class*="rounded"], aside, form') || gen.parentElement;
    return { chain, panelHtml: (panel ? panel.outerHTML.slice(0, 5000) : 'none') };
  })()`, returnByValue: true });
  console.log(JSON.stringify(r.result.value, null, 1));
  ws.close();
})();
