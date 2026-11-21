// Click a control on outlook.tw and dump the resulting email list.
//   node outlook_click.js <buttonText> [port]
const PORT = +(process.argv[3] || 9337);
const WANT = process.argv[2];

(async () => {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find(t => t.type === 'page' && /outlook\.tw/.test(t.url));
  if (!page) throw new Error('no outlook.tw tab');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const my = ++id;
    const on = ev => {
      const m = JSON.parse(ev.data);
      if (m.id !== my) return;
      ws.removeEventListener('message', on);
      m.error ? reject(new Error(JSON.stringify(m.error))) : resolve(m.result);
    };
    ws.addEventListener('message', on);
    ws.send(JSON.stringify({ id: my, method, params }));
  });
  await send('Runtime.enable');
  const expr = async code => {
    const r = await send('Runtime.evaluate', { expression: code, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 500));
    return r.result.value;
  };

  const clicked = await expr(`(() => {
    const want = ${JSON.stringify(WANT)};
    const btns = [...document.querySelectorAll('button, a, div[role=button]')]
      .filter(b => (b.innerText || '').replace(/\\s+/g, '').includes(want.replace(/\\s+/g, '')));
    if (!btns.length) return { ok: false, seen: [...document.querySelectorAll('button')].map(b => b.innerText.trim()).filter(Boolean).slice(0, 20) };
    btns[0].click();
    return { ok: true, clicked: btns[0].innerText.trim() };
  })()`);
  console.log('click', JSON.stringify(clicked));
  await new Promise(r => setTimeout(r, 6000));

  const state = await expr(`(() => {
    const t = document.body.innerText.replace(/\\s+/g, ' ');
    return { text: t.slice(0, 900), mailboxes: document.querySelectorAll('[class*=mailbox],[class*=email]').length };
  })()`);
  console.log('state', JSON.stringify(state, null, 1));
  ws.close(); process.exit(0);
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });