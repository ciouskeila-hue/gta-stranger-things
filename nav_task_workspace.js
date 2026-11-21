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

  // Let's directly navigate to workspace with this task ID:
  // taskId: eb5df125-e0b1-487b-a5e4-3c5d5c535b44
  console.log('Navigating directly to workspace editor for this task...');
  await send('Page.navigate', { url: 'https://studio.tripo3d.ai/workspace/generate/eb5df125-e0b1-487b-a5e4-3c5d5c535b44' });
  await new Promise(r => setTimeout(r, 6000));

  const pageInfo = await send('Runtime.evaluate', {
    expression: `(() => {
      // Find all tools on left/top bar: Rig, Retopo, Animate, etc.
      const elements = [...document.querySelectorAll('*')].filter(el => {
        const t = (el.innerText||'').trim();
        return (t === 'Rig' || t === 'Animate' || t === 'Retopo' || t === 'Export' || t === 'Download') && el.children.length === 0;
      }).map(el => {
        const r = el.getBoundingClientRect();
        return { text: el.innerText.trim(), tag: el.tagName, x: r.left + r.width/2, y: r.top + r.height/2, w: r.width, h: r.height };
      });
      return { url: location.href, elements };
    })()`,
    returnByValue: true
  });
  console.log('Workspace elements:', JSON.stringify(pageInfo.result.value, null, 2));

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_workspace_direct_editor.png', Buffer.from(shot.data, 'base64'));

  ws.close();
})().catch(console.error);
