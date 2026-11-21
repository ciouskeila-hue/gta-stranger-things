const PORT = 9336;
(async () => {
  const list = await (await fetch('http://127.0.0.1:' + PORT + '/json/list')).json();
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

  const res = await send('Runtime.evaluate', {
    expression: `(() => {
      // Find top-right X button
      const allDivs = [...document.querySelectorAll('div, button, span')];
      const hits = [];
      for (const el of allDivs) {
        const r = el.getBoundingClientRect();
        if (r.right > 1500 && r.top < 200 && r.width > 15 && r.width < 100) {
          hits.push({ tag: el.tagName, cls: el.className, text: el.innerText, r });
        }
      }
      return hits;
    })()`,
    returnByValue: true
  });
  console.log(JSON.stringify(res.result.value, null, 2));
  ws.close();
})().catch(console.error);
