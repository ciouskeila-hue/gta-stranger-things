const PORT = 9336;
const fs = require('fs');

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
  await send('Network.enable');

  ws.addEventListener('message', ev => {
    const msg = JSON.parse(ev.data);
    if (msg.method === 'Network.responseReceived') {
      const url = msg.params.response.url;
      if (/glb|gltf|fbx|animation|model|tripo/i.test(url)) {
        console.log('NETWORK URL:', url);
      }
    }
  });

  console.log('Clicking "agree" preset animation...');
  await send('Runtime.evaluate', {
    expression: `(() => {
      const item = [...document.querySelectorAll('div, span, p')].find(el => (el.innerText || '').trim() === 'agree');
      if (item) {
        let cur = item;
        while (cur && cur.parentElement && !cur.parentElement.className.includes('grid')) {
          cur = cur.parentElement;
        }
        (cur || item).click();
      }
    })()`
  });

  await new Promise(r => setTimeout(r, 6000));
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('C:\\Users\\pc\\gta-web\\dl\\anim_playing_state.png', Buffer.from(shot.data, 'base64'));

  ws.close();
})().catch(console.error);