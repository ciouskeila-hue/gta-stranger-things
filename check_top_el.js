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

  const topEl = await send('Runtime.evaluate', {
    expression: `(() => {
      const el = document.elementFromPoint(836, 778);
      return el ? {
        tag: el.tagName,
        className: el.className,
        outerHTML: el.outerHTML.slice(0, 150),
        parent: el.parentElement ? { tag: el.parentElement.tagName, className: el.parentElement.className } : null
      } : null;
    })()`,
    returnByValue: true
  });
  console.log('Element at (836, 778):', JSON.stringify(topEl.result.value, null, 2));

  // Also check if there's an overlay or backdrop intercepting clicks
  const overlays = await send('Runtime.evaluate', {
    expression: `(() => {
      return [...document.querySelectorAll('*')].filter(el => {
        const s = window.getComputedStyle(el);
        return (s.position === 'fixed' || s.position === 'absolute') && parseInt(s.zIndex) > 10;
      }).map(el => {
        const r = el.getBoundingClientRect();
        return {
          tag: el.tagName,
          className: el.className.slice(0, 50),
          zIndex: window.getComputedStyle(el).zIndex,
          r: { x: r.left, y: r.top, w: r.width, h: r.height }
        };
      });
    })()`,
    returnByValue: true
  });
  console.log('Overlays:', JSON.stringify(overlays.result.value, null, 2));

  ws.close();
})().catch(console.error);
