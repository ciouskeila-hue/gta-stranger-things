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

  console.log('Inspecting model page elements and Edit in Workspace button...');
  const res = await send('Runtime.evaluate', {
    expression: `(() => {
      const editBtn = [...document.querySelectorAll('button')].find(b => (b.innerText || '').includes('Edit in Workspace'));
      const exportBtn = [...document.querySelectorAll('button')].find(b => (b.innerText || '').includes('Export'));
      const rigBtn = [...document.querySelectorAll('button')].find(b => (b.innerText || '').includes('Rig'));

      return {
        url: location.href,
        editBtn: editBtn ? { text: editBtn.innerText, rect: editBtn.getBoundingClientRect() } : null,
        exportBtn: exportBtn ? { text: exportBtn.innerText, rect: exportBtn.getBoundingClientRect() } : null,
        rigBtn: rigBtn ? { text: rigBtn.innerText, rect: rigBtn.getBoundingClientRect() } : null
      };
    })()`,
    returnByValue: true
  });
  console.log('Buttons:', JSON.stringify(res.result.value, null, 2));

  // Click Edit in Workspace
  const editBtn = await send('Runtime.evaluate', {
    expression: `(() => {
      const editBtn = [...document.querySelectorAll('button')].find(b => (b.innerText || '').includes('Edit in Workspace'));
      if (editBtn) {
        editBtn.click();
        return true;
      }
      return false;
    })()`,
    returnByValue: true
  });
  console.log('Clicked Edit in Workspace:', editBtn.result.value);

  await new Promise(r => setTimeout(r, 4000));

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_workspace_with_model.png', Buffer.from(shot.data, 'base64'));

  const curUrl = await send('Runtime.evaluate', { expression: 'location.href', returnByValue: true });
  console.log('Current URL:', curUrl.result.value);

  ws.close();
})().catch(console.error);
