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
    const res = { steps: [] };
    // 1. click the 图片 / 模型 tab? Look for an editable area near "使用图片或文字"
    const hint = [...document.querySelectorAll('*')].find(e => e.children.length === 0 && (e.textContent||'').includes('使用图片或文字'));
    res.hintFound = !!hint;
    if (hint) {
      let p = hint.closest('div');
      for (let i = 0; i < 6 && p; i++) {
        res.steps.push({ i, tag: p.tagName, cls: (p.className||'').toString().slice(0,140), h: Math.round(p.getBoundingClientRect().height), w: Math.round(p.getBoundingClientRect().width), kids: p.children.length });
        p = p.parentElement;
      }
      const box = hint.closest('div[class*="rounded"]');
      res.boxHtml = box ? box.outerHTML.slice(0, 3000) : null;
    }
    return res;
  })()`, returnByValue: true });
  console.log(JSON.stringify(r.result.value, null, 1));
  ws.close();
})();
