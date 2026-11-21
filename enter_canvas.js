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

  console.log('Navigating to Canvas...');
  await send('Page.navigate', { url: 'https://studio.tripo3d.ai/canvas' });
  await new Promise(r => setTimeout(r, 5000));

  // Click "Create New Canvas"
  const createBtn = await send('Runtime.evaluate', {
    expression: `(() => {
      const b = [...document.querySelectorAll('button, div')].find(el => (el.innerText||'').trim() === 'Create New Canvas');
      if (!b) return null;
      const r = b.getBoundingClientRect();
      return { x: r.left + r.width/2, y: r.top + r.height/2 };
    })()`,
    returnByValue: true
  });
  console.log('Create canvas btn:', JSON.stringify(createBtn.result.value));

  if (createBtn.result.value) {
    const { x, y } = createBtn.result.value;
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
    await new Promise(r => setTimeout(r, 4000));
  }

  // Inspect tools inside canvas: look for Image generation / img2img / text2img
  const tools = await send('Runtime.evaluate', {
    expression: `(() => {
      const allText = [...document.querySelectorAll('button, [role=button], span, div')].map(e => (e.innerText||'').trim()).filter(t => t.length > 0 && t.length < 30);
      const inputs = [...document.querySelectorAll('input, textarea')].map(i => ({ tag: i.tagName, type: i.type, placeholder: i.placeholder }));
      return {
        url: location.href,
        inputs,
        tools: [...new Set(allText)].slice(0, 30)
      };
    })()`,
    returnByValue: true
  });
  console.log('Canvas workspace tools:', JSON.stringify(tools.result.value, null, 2));

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_canvas_new.png', Buffer.from(shot.data, 'base64'));

  ws.close();
})().catch(console.error);
