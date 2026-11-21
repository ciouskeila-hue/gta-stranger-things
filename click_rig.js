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

  console.log('Waiting 5s for model viewport to load, then checking Rig tool on the left toolbar...');
  await new Promise(r => setTimeout(r, 5000));

  const tools = await send('Runtime.evaluate', {
    expression: `(() => {
      // Find left toolbar icons
      const items = [...document.querySelectorAll('*')].filter(el => {
        const text = (el.innerText || '').trim();
        return ['Rig', 'Smart UV', 'Texture', 'Retopo', 'Segment', 'Model'].includes(text);
      }).map(el => ({
        text: el.innerText.trim(),
        tag: el.tagName,
        className: el.className
      }));

      return {
        url: location.href,
        tools: items
      };
    })()`,
    returnByValue: true
  });
  console.log('Toolbar tools:', JSON.stringify(tools.result.value, null, 2));

  // Click Rig tool
  const clickedRig = await send('Runtime.evaluate', {
    expression: `(() => {
      const rig = [...document.querySelectorAll('*')].find(el => (el.innerText || '').trim() === 'Rig');
      if (rig) {
        rig.click();
        return true;
      }
      return false;
    })()`,
    returnByValue: true
  });
  console.log('Clicked Rig:', clickedRig.result.value);

  await new Promise(r => setTimeout(r, 3000));

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_rig_panel.png', Buffer.from(shot.data, 'base64'));

  ws.close();
})().catch(console.error);
