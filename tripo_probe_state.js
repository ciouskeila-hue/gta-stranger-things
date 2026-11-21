const PORT = 9335;
(async () => {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find(t => t.type === 'page' && /tripo3d/.test(t.url));
  if (!page) { console.log("NO PAGE"); return; }
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const send = (m, p = {}) => new Promise((resolve, reject) => {
    const my = ++id;
    const on = ev => { const j = JSON.parse(ev.data); if (j.id !== my) return;
      ws.removeEventListener('message', on);
      j.error ? reject(new Error(JSON.stringify(j.error))) : resolve(j.result); };
    ws.addEventListener('message', on);
    ws.send(JSON.stringify({ id: my, method: m, params: p }));
    setTimeout(() => reject(new Error('timeout ' + m)), 30000);
  });
  await send('Runtime.enable');
  const r = await send('Runtime.evaluate', { expression: `(() => {
    const vis = el => { const b = el.getBoundingClientRect(); const s = getComputedStyle(el);
      return b.width > 4 && b.height > 4 && s.visibility !== 'hidden' && s.display !== 'none'; };
    const t = document.body.innerText.replace(/\\s+/g, ' ');
    const btns = [...document.querySelectorAll('button, a')].filter(vis).map(b => (b.innerText||'').trim()).filter(Boolean);
    return { url: location.href, loggedOut: /注册\\/登录/.test(t),
             text: t.slice(0, 500), btns: btns.slice(0, 25),
             hasTextarea: [...document.querySelectorAll('textarea')].length };
  })()`, returnByValue: true, awaitPromise: true });
  console.log(JSON.stringify(r.result.value, null, 1));
  ws.close();
})();
