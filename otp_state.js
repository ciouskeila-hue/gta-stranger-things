const PORT = 9336;
const fs = require('fs');

(async () => {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find(t => t.type === 'page' && /tripo3d/.test(t.url));
  if (!page) { console.log('no tripo page'); return; }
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

  const info = await send('Runtime.evaluate', {
    expression: `(() => {
      const inputs = [...document.querySelectorAll('input')].map(i => {
        const r = i.getBoundingClientRect();
        return { type: i.type, maxLength: i.maxLength, val: i.value, placeholder: i.placeholder,
                 x: r.x + r.width/2, y: r.y + r.height/2, w: r.width, h: r.height, visible: r.width > 0 && r.height > 0 };
      });
      const texts = [...document.querySelectorAll('button,div,span')].filter(e => {
        const t = (e.innerText||'').trim();
        return t && t.length < 40 && /验证|登录|注册|继续|确认/.test(t);
      }).map(e => {
        const r = e.getBoundingClientRect();
        return { tag: e.tagName, text: (e.innerText||'').trim(), x: r.x+r.width/2, y: r.y+r.height/2, w: r.width, h: r.height };
      });
      return { url: location.href, inputs, texts: texts.slice(0, 25) };
    })()`,
    returnByValue: true
  });
  console.log(JSON.stringify(info.result.value, null, 2));

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_otp_state.png', Buffer.from(shot.data, 'base64'));
  ws.close();
})().catch(e => { console.error(e); process.exit(1); });
