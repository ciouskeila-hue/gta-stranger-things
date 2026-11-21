const fs = require('fs');
const PORT = 9336;

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function main() {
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

  const inputEl = await send('Runtime.evaluate', {
    expression: `(() => {
      const el = document.querySelector('input[type="email"]');
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    })()`,
    returnByValue: true
  });
  console.log('Input center:', inputEl.result.value);

  // Click input
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: inputEl.result.value.x, y: inputEl.result.value.y, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: inputEl.result.value.x, y: inputEl.result.value.y, button: 'left' });
  await sleep(200);

  // Select all & delete existing
  await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', windowsVirtualKeyCode: 65, unmodifiedText: 'a', text: 'a', modifiers: 2 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', windowsVirtualKeyCode: 65, modifiers: 2 });
  await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', windowsVirtualKeyCode: 8 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', windowsVirtualKeyCode: 8 });

  // Type text using insertText
  const testEmail = 'miketest2026@sharklasers.com';
  console.log(`Inserting text ${testEmail}...`);
  await send('Input.insertText', { text: testEmail });
  await sleep(500);

  const valAfter = await send('Runtime.evaluate', {
    expression: `document.querySelector('input[type="email"]').value`,
    returnByValue: true
  });
  console.log('Value after typing:', valAfter.result.value);

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('C:\\Users\\pc\\gta-web\\dl\\native_type_result.png', Buffer.from(shot.data, 'base64'));

  ws.close();
}

main().catch(console.error);
