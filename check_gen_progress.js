const fs = require('fs');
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
  await send('Page.enable');

  // Dismiss "View Your Model" by clicking OK button (around x: 563, y: 975)
  // or dismiss all modals via DOM
  await send('Runtime.evaluate', {
    expression: `(() => {
      const okBtn = [...document.querySelectorAll('button')].find(b => (b.innerText||'').trim() === 'OK');
      if (okBtn) okBtn.click();
      // Also remove offer popup
      [...document.querySelectorAll('div')].forEach(d => {
        if (d.innerText.includes('Limited-time Offer') && (d.className.includes('fixed') || d.className.includes('absolute'))) {
          d.remove();
        }
      });
    })()`
  });

  await new Promise(r => setTimeout(r, 2000));

  // Check generation progress text in page
  const status = await send('Runtime.evaluate', {
    expression: `(() => {
      const text = document.body.innerText;
      const match = text.match(/(\d+%\s*Generating|Generating\.\.\.|\d+%\s*生成中|生成中\.\.\.)/i) ||
                    text.match(/(\d+%).*?(?:Generating|生成)/i);
      return {
        url: location.href,
        statusText: match ? match[0] : 'generating detected in 3D canvas',
        bodyExcerpt: text.slice(0, 300)
      };
    })()`,
    returnByValue: true
  });
  console.log('Status:', JSON.stringify(status.result.value, null, 2));

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_progress.png', Buffer.from(shot.data, 'base64'));

  ws.close();
})().catch(console.error);
