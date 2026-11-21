// Put the port-9222 browser back on the game and report what it is showing.
const PORT = +(process.argv[2] || 9222);
const URL = process.argv[3] || 'http://127.0.0.1:8080/index.html';
(async () => {
  let list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  let page = list.find(t => t.type === 'page' && /127\.0\.0\.1:8080/.test(t.url));
  if (!page) {
    const created = await (await fetch(`http://127.0.0.1:${PORT}/json/new?${encodeURIComponent(URL)}`,
      { method: 'PUT' })).json();
    console.log('created target', created.id);
    await new Promise(r => setTimeout(r, 1500));
    list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
    page = list.find(t => t.id === created.id);
  } else {
    const ws0 = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws0.onopen = res; ws0.onerror = rej; });
    let id = 0;
    const send = (m, p = {}) => new Promise(resolve => {
      const my = ++id;
      const on = ev => {
        const o = JSON.parse(ev.data);
        if (o.id !== my) return;
        ws0.removeEventListener('message', on);
        resolve(o.result);
      };
      ws0.addEventListener('message', on);
      ws0.send(JSON.stringify({ id: my, method: m, params: p }));
    });
    await send('Page.enable');
    await send('Page.navigate', { url: URL });
    ws0.close();
  }
  await new Promise(r => setTimeout(r, 2500));
  console.log('now at', page.url);
  process.exit(0);
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });