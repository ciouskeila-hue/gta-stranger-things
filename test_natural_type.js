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

  const info = await send('Runtime.evaluate', {
    expression: `(() => {
      const inputs = [...document.querySelectorAll('input')].filter(i => i.type !== 'file');
      return inputs.map(i => ({ val: i.value, rect: i.getBoundingClientRect().toJSON() }));
    })()`,
    returnByValue: true
  });
  console.log('Inputs:', JSON.stringify(info.result.value, null, 2));

  // Focus first cell and clear all
  await send('Runtime.evaluate', {
    expression: `(() => {
      const inputs = [...document.querySelectorAll('input')].filter(i => i.type !== 'file');
      inputs.forEach(i => {
        const valSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
        valSetter.call(i, '');
        i.dispatchEvent(new Event('input', { bubbles: true }));
      });
      if (inputs[0]) inputs[0].focus();
    })()`
  });

  // Type '312505' naturally one char at a time into the active element
  const code = '312505';
  console.log(`Typing ${code} naturally...`);
  for (const ch of code) {
    const vk = 48 + parseInt(ch);
    await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', windowsVirtualKeyCode: vk, text: ch, unmodifiedText: ch });
    await send('Input.dispatchKeyEvent', { type: 'char', text: ch, unmodifiedText: ch });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', windowsVirtualKeyCode: vk });
    await new Promise(r => setTimeout(r, 150));
  }

  await new Promise(r => setTimeout(r, 4000));
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('C:\\Users\\pc\\gta-web\\dl\\natural_typing_result.png', Buffer.from(shot.data, 'base64'));
  console.log('Done!');
  ws.close();
})().catch(console.error);
