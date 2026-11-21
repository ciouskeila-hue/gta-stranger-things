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
    const ta = [...document.querySelectorAll('textarea')];
    return {
      url: location.href,
      taCount: ta.length,
      taVals: ta.map(t => ({ v: t.value.slice(0,60), h: Math.round(t.getBoundingClientRect().height) })),
      genBtns: [...document.querySelectorAll('button')].filter(b => /生成/.test((b.innerText||''))).map(b => ({ t: (b.innerText||'').trim().replace(/\\n/g,'|'), d: b.disabled })),
      bodyTail: document.body.innerText.slice(0, 300)
    };
  })()`, returnByValue: true });
  console.log(JSON.stringify(r.result.value, null, 1));
  ws.close();
})();
