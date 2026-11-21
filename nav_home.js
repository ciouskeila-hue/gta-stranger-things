const PORT = 9336;
const fs = require('fs');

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

  console.log('Navigating to https://studio.tripo3d.ai/ ...');
  await send('Page.navigate', { url: 'https://studio.tripo3d.ai/' });
  await new Promise(r => setTimeout(r, 5000));

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_home_main.png', Buffer.from(shot.data, 'base64'));

  // inspect what's on the page
  const pageInfo = await send('Runtime.evaluate', {
    expression: `(() => {
      return {
        url: location.href,
        inputs: [...document.querySelectorAll('input')].map(i => ({ type: i.type, placeholder: i.placeholder, accept: i.accept })),
        buttons: [...document.querySelectorAll('button')].map(b => (b.innerText||'').trim()).filter(Boolean).slice(0, 20)
      };
    })()`,
    returnByValue: true
  });
  console.log('Page info:', JSON.stringify(pageInfo.result.value, null, 2));

  ws.close();
})().catch(e => { console.error(e); process.exit(1); });
