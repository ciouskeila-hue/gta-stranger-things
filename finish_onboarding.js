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

  // 1. Click "全部接受" for cookies if present
  const acceptCookie = await send('Runtime.evaluate', {
    expression: `(() => {
      const b = [...document.querySelectorAll('button')].find(x => (x.innerText||'').trim() === '全部接受');
      if (b) { const r = b.getBoundingClientRect(); return { x: r.x+r.width/2, y: r.y+r.height/2 }; }
      return null;
    })()`,
    returnByValue: true
  });
  if (acceptCookie.result.value) {
    console.log('Accepting cookies...');
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: acceptCookie.result.value.x, y: acceptCookie.result.value.y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: acceptCookie.result.value.x, y: acceptCookie.result.value.y, button: 'left', clickCount: 1 });
    await new Promise(r => setTimeout(r, 500));
  }

  // 2. Select "角色"
  const charOpt = await send('Runtime.evaluate', {
    expression: `(() => {
      const el = [...document.querySelectorAll('*')].find(x => (x.innerText||'').trim() === '角色' && x.getBoundingClientRect().height < 40);
      if (el) { const r = el.getBoundingClientRect(); return { x: r.x+r.width/2, y: r.y+r.height/2 }; }
      return null;
    })()`,
    returnByValue: true
  });
  if (charOpt.result.value) {
    console.log('Selecting 角色 at', charOpt.result.value.x, charOpt.result.value.y);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: charOpt.result.value.x, y: charOpt.result.value.y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: charOpt.result.value.x, y: charOpt.result.value.y, button: 'left', clickCount: 1 });
    await new Promise(r => setTimeout(r, 1000));
  }

  // 3. Click "下一步" or "进入"
  const nextBtn = await send('Runtime.evaluate', {
    expression: `(() => {
      const b = [...document.querySelectorAll('button')].find(x => /下一步|完成|开始|进入/.test((x.innerText||'').trim()) && !x.disabled);
      if (b) { const r = b.getBoundingClientRect(); return { text: b.innerText.trim(), x: r.x+r.width/2, y: r.y+r.height/2 }; }
      return null;
    })()`,
    returnByValue: true
  });
  if (nextBtn.result.value) {
    console.log('Clicking next:', nextBtn.result.value);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: nextBtn.result.value.x, y: nextBtn.result.value.y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: nextBtn.result.value.x, y: nextBtn.result.value.y, button: 'left', clickCount: 1 });
    await new Promise(r => setTimeout(r, 3000));
  }

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_workspace2.png', Buffer.from(shot.data, 'base64'));

  ws.close();
})().catch(e => { console.error(e); process.exit(1); });
