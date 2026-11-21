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

  // Look for "Edit in Workspace" button at bottom-left of the preview modal
  const btnInfo = await send('Runtime.evaluate', {
    expression: `(() => {
      const b = [...document.querySelectorAll('button, div, a')].find(el => (el.innerText || '').includes('Edit in Workspace'));
      if (!b) return null;
      const r = b.getBoundingClientRect();
      return { text: b.innerText, x: r.left + r.width/2, y: r.top + r.height/2 };
    })()`,
    returnByValue: true
  });
  console.log('Edit in Workspace button:', JSON.stringify(btnInfo.result.value));

  if (btnInfo.result.value) {
    const { x, y } = btnInfo.result.value;
    console.log(`Clicking Edit in Workspace at ${x}, ${y}...`);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  } else {
    // Or click at around x: 80, y: 940
    console.log('Clicking at estimated coords 80, 940...');
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 80, y: 940, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 80, y: 940, button: 'left', clickCount: 1 });
  }

  console.log('Waiting 6s for workspace editor to load...');
  await new Promise(r => setTimeout(r, 6000));

  const curState = await send('Runtime.evaluate', {
    expression: `(() => {
      const allText = document.body.innerText;
      const tools = [...document.querySelectorAll('button, div, span')].filter(e => {
        const t = (e.innerText||'').trim();
        return /Rig|Animate|骨骼|绑定/i.test(t) && e.getBoundingClientRect().width > 15 && e.getBoundingClientRect().height > 15;
      }).map(e => {
        const r = e.getBoundingClientRect();
        return { text: (e.innerText||'').trim(), x: r.left + r.width/2, y: r.top + r.height/2, w: r.width, h: r.height };
      });
      return { url: location.href, tools: tools.slice(0, 10) };
    })()`,
    returnByValue: true
  });
  console.log('Current state:', JSON.stringify(curState.result.value, null, 2));

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_workspace_rig.png', Buffer.from(shot.data, 'base64'));

  ws.close();
})().catch(console.error);
