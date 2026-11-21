const PORT = +(process.argv[2] || 9222);
(async () => {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find(t => t.type === 'page' && /127\.0\.0\.1:8080/.test(t.url));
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
  await send('Page.enable');
  const before = await send('Runtime.evaluate', {
    expression: `({ hidden: document.hidden, vis: document.visibilityState,
      hasFocus: document.hasFocus(), gameTime: window.__game ? window.__game.state.running : null })`,
    returnByValue: true,
  });
  console.log('before', JSON.stringify(before.result.value));
  await send('Page.bringToFront');
  await new Promise(r => setTimeout(r, 1200));
  // count real animation frames now
  await send('Runtime.evaluate', { expression: `window.__f = 0; (function t(){ window.__f++; requestAnimationFrame(t); })();` });
  await new Promise(r => setTimeout(r, 1500));
  const after = await send('Runtime.evaluate', {
    expression: `({ hidden: document.hidden, vis: document.visibilityState, frames: window.__f })`,
    returnByValue: true,
  });
  console.log('after', JSON.stringify(after.result.value));
  ws.close(); process.exit(0);
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });