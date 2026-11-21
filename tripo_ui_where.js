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
    const btn = [...document.querySelectorAll('button')].find(b => /^生成\\s*\\d*$/.test((b.innerText||'').trim().replace(/\\n/g,' ')));
    if (!btn) return {err:'no btn'};
    const rec = btn.getBoundingClientRect();
    const cx = Math.round(rec.x + rec.width/2), cy = Math.round(rec.y + rec.height/2);
    const at = document.elementFromPoint(cx, cy);
    const det = (el) => el ? { tag: el.tagName, cls: (el.className||'').toString().slice(0,90), id: el.id, txt: (el.innerText||'').trim().slice(0,30) } : null;
    // walk up from the button to see which ancestors are display:none or zero-size
    let p = btn, chain = [];
    for (let i=0;i<10&&p;i++){ const s=getComputedStyle(p); const rr=p.getBoundingClientRect(); chain.push({i, tag:p.tagName, disp:s.display, vis:s.visibility, op:s.opacity, rect:[Math.round(rr.x),Math.round(rr.y),Math.round(rr.width),Math.round(rr.height)]}); p=p.parentElement; }
    return { cx, cy, at: det(at), chain, btnRect: [Math.round(rec.x),Math.round(rec.y),Math.round(rec.width),Math.round(rec.height)] };
  })()`, returnByValue: true });
  console.log(JSON.stringify(r.result.value, null, 1));
  ws.close();
})();
