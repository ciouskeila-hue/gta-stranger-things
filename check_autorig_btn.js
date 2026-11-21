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
  await send('Page.enable');

  // Dismiss paywall modal
  await send('Runtime.evaluate', {
    expression: `(() => {
      document.querySelectorAll('button').forEach(b => {
        if (b.innerText === '✕' || b.innerText === '×') b.click();
      });
    })()`
  });

  await new Promise(r => setTimeout(r, 1000));

  // Check state of Auto Rig button on left panel
  const btnState = await send('Runtime.evaluate', {
    expression: `(() => {
      const b = [...document.querySelectorAll('button')].find(x => (x.innerText || '').includes('Auto Rig'));
      return b ? { text: b.innerText, disabled: b.disabled, class: b.className } : null;
    })()`,
    returnByValue: true
  });
  console.log('Auto Rig button:', JSON.stringify(btnState.result.value));
  ws.close();
})().catch(console.error);
