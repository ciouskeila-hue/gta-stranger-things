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
  const r1 = await send('Runtime.evaluate', { expression: `(() => {
    const pen = [...document.querySelectorAll('button')].find(b => b.querySelector('[class*="i-tripo:pen"]'));
    if (!pen) return {ok:false};
    pen.click();
    return {ok:true};
  })()`, returnByValue: true });
  console.log('pen click:', JSON.stringify(r1.result.value));
  await new Promise(r => setTimeout(r, 3500));
  const r2 = await send('Runtime.evaluate', { expression: `(() => ({
    textareas: [...document.querySelectorAll('textarea')].map(t => ({h: Math.round(t.getBoundingClientRect().height), w: Math.round(t.getBoundingClientRect().width), ph: t.placeholder, cls:(t.className||'').toString().slice(0,80)})),
    coedit: [...document.querySelectorAll('[contenteditable="true"]')].map(e => ({tag:e.tagName,h:Math.round(e.getBoundingClientRect().height),cls:(e.className||'').toString().slice(0,80)})),
    genBtns: [...document.querySelectorAll('button')].map(b=>(b.innerText||'').trim()).filter(t=>/生成/.test(t)).slice(0,8)
  }))()`, returnByValue: true });
  console.log(JSON.stringify(r2.result.value, null, 1));
  ws.close();
})();
