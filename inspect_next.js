const PORT = 9336;

(async () => {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find(t => t.type === 'page' && /tripo3d/.test(t.url));
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise(r => ws.onopen = r);
  let id = 0;
  const send = (m, p={}) => new Promise((res, rej) => {
    const my = ++id;
    const h = ev => {
      const msg = JSON.parse(ev.data);
      if (msg.id === my) { ws.removeEventListener('message', h); msg.error ? rej(msg.error) : res(msg.result); }
    };
    ws.addEventListener('message', h);
    ws.send(JSON.stringify({id: my, method: m, params: p}));
  });
  await send('Runtime.enable');

  const tree = await send('Runtime.evaluate', {
    expression: `(() => {
      const el = [...document.querySelectorAll('*')].find(e => (e.innerText||'').trim() === 'Next' && e.children.length === 0);
      if (!el) return 'no leaf';
      const lineage = [];
      let cur = el;
      while (cur && lineage.length < 8) {
        lineage.push({
          tag: cur.tagName,
          class: cur.className,
          id: cur.id,
          hasClick: typeof cur.onclick === 'function',
          events: Object.keys(cur).filter(k => k.startsWith('__react'))
        });
        cur = cur.parentElement;
      }
      return lineage;
    })()`,
    returnByValue: true
  });
  console.log('Lineage:', JSON.stringify(tree.result.value, null, 2));

  ws.close();
})().catch(console.error);
