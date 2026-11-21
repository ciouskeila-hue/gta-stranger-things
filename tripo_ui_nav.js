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
  await send('Page.enable');
  await send('Page.navigate', { url: 'https://studio.tripo3d.ai/zh/workspace/generate' });
  await new Promise(r => setTimeout(r, 12000));
  const r = await send('Runtime.evaluate', { expression: `(() => {
    return {
      url: location.href,
      textareas: [...document.querySelectorAll('textarea')].map(t => ({h: Math.round(t.getBoundingClientRect().height), ph: t.placeholder, cls: (t.className||'').toString().slice(0,60)})),
      coedit: [...document.querySelectorAll('[contenteditable="true"]')].map(e => ({tag: e.tagName, h: Math.round(e.getBoundingClientRect().height)})),
      genBtns: [...document.querySelectorAll('button')].map(b => (b.innerText||'').trim()).filter(t => /生成/.test(t)).slice(0,10),
      text: document.body.innerText.slice(0, 400)
    };
  })()`, returnByValue: true });
  console.log(JSON.stringify(r.result.value, null, 1));
  ws.close();
})();
