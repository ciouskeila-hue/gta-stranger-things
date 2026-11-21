const fs = require('fs');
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
  await send('Runtime.enable'); await send('Page.enable');
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('C:\\Users\\pc\\gta-web\\dl\\state_now.png', Buffer.from(shot.data, 'base64'));
  const info = await send('Runtime.evaluate', {
    expression: `(() => {
      const inputs = [...document.querySelectorAll('input')].map(i => ({ph:i.placeholder, t:i.type, v:i.value, r:i.getBoundingClientRect().toJSON()}));
      const btns = [...document.querySelectorAll('button')].map(b => b.innerText.trim()).filter(Boolean);
      return {inputs, btns, bodyText: document.body.innerText.slice(0, 1200)};
    })()`,
    returnByValue: true
  });
  fs.writeFileSync('C:\\Users\\pc\\gta-web\\dl\\state_now.json', JSON.stringify(info.result.value, null, 2));
  console.log('saved');
  ws.close();
})().catch(console.error);