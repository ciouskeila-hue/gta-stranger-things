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

  const dialogs = await send('Runtime.evaluate', {
    expression: `(() => {
      const topDialog = [...document.querySelectorAll('div[class*="fixed z-60"], div[class*="fixed z-50"]')].filter(d => {
        const r = d.getBoundingClientRect();
        return r.width > 500 && r.height > 400;
      });
      return topDialog.map(d => ({
        tag: d.tagName,
        class: d.className,
        style: d.getAttribute('style'),
        zIndex: window.getComputedStyle(d).zIndex,
        text: d.innerText.slice(0, 100)
      }));
    })()`,
    returnByValue: true
  });
  console.log('Dialogs:', JSON.stringify(dialogs.result.value, null, 2));

  // Find cookie banner: "w-122 box-border bottom-6 right-6 fixed z-50 max-m" and click Accept All on it
  const cookieBtn = await send('Runtime.evaluate', {
    expression: `(() => {
      const cookieBox = document.querySelector('div.w-122');
      if (!cookieBox) return 'no cookie box';
      const b = [...cookieBox.querySelectorAll('button')].find(x => (x.innerText||'').includes('Accept All'));
      if (b) {
        b.click();
        return 'clicked accept all in cookie box';
      }
      return 'accept all btn not found';
    })()`,
    returnByValue: true
  });
  console.log('Cookie box click:', cookieBtn.result.value);

  ws.close();
})().catch(console.error);
