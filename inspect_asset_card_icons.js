const fs = require('fs');
(async () => {
  const PORT = 9336;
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

  const btnsInfo = await send('Runtime.evaluate', {
    expression: `(() => {
      const targets = [
        { x: 1787, y: 237 },
        { x: 1839, y: 237 },
        { x: 1863, y: 237 }
      ];

      return targets.map(t => {
        const el = document.elementFromPoint(t.x, t.y);
        return {
          point: t,
          tag: el ? el.tagName : null,
          title: el ? (el.getAttribute('title') || el.getAttribute('aria-label') || el.innerText) : null,
          outer: el ? el.outerHTML.slice(0, 300) : null
        };
      });
    })()`,
    returnByValue: true
  });
  console.log('Action icons on Mike card:', JSON.stringify(btnsInfo.result.value, null, 2));

  ws.close();
})().catch(console.error);
