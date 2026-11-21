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
  await send('Page.enable');

  console.log('Clicking Auto Rig 20 button...');
  const res = await send('Runtime.evaluate', {
    expression: `(() => {
      const btn = [...document.querySelectorAll('button')].find(b => (b.innerText || '').includes('Auto Rig'));
      if (!btn) return { clicked: false, error: 'Button not found' };
      btn.click();
      return { clicked: true, text: btn.innerText };
    })()`,
    returnByValue: true
  });
  console.log('Click result:', JSON.stringify(res.result.value, null, 2));

  await new Promise(r => setTimeout(r, 4000));

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_autorig_started.png', Buffer.from(shot.data, 'base64'));

  const curState = await send('Runtime.evaluate', {
    expression: `(() => {
      return {
        url: location.href,
        text: document.body.innerText.slice(0, 400),
        hasRiggingProgress: document.body.innerText.includes('Rigging') || document.body.innerText.includes('Generating') || document.body.innerText.includes('Wait')
      };
    })()`,
    returnByValue: true
  });
  console.log('State after Auto Rig click:', JSON.stringify(curState.result.value, null, 2));

  ws.close();
})().catch(console.error);
