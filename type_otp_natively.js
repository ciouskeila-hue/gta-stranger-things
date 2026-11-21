const fs = require('fs');
const PORT = 9336;

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function main() {
  const code = "467502";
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

  const cells = await send('Runtime.evaluate', {
    expression: `(() => {
      const inputs = [...document.querySelectorAll('input')].filter(i => i.type !== 'file');
      const list = inputs.filter(i => {
        const r = i.getBoundingClientRect();
        return r.width > 20 && r.width < 100 && r.height > 20;
      }).sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left);
      return list.map(i => {
        const r = i.getBoundingClientRect();
        return { x: r.x + r.width/2, y: r.y + r.height/2 };
      });
    })()`,
    returnByValue: true
  });
  console.log('Cells coords:', cells.result.value);

  // Click first cell
  const first = cells.result.value[0];
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: first.x, y: first.y, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: first.x, y: first.y, button: 'left' });
  await sleep(100);

  // Type keys natively one by one
  for (let i = 0; i < code.length; i++) {
    const char = code[i];
    const cell = cells.result.value[i];
    // Click cell directly
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: cell.x, y: cell.y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: cell.x, y: cell.y, button: 'left' });
    await sleep(100);

    const vk = 48 + parseInt(char);
    await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', windowsVirtualKeyCode: vk, text: char, unmodifiedText: char });
    await send('Input.dispatchKeyEvent', { type: 'char', text: char, unmodifiedText: char });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', windowsVirtualKeyCode: vk });
    await sleep(200);
  }

  // Press Enter on the last input
  await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', windowsVirtualKeyCode: 13, text: '\r' });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', windowsVirtualKeyCode: 13 });

  await sleep(4000);
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('C:\\Users\\pc\\gta-web\\dl\\native_otp_typed.png', Buffer.from(shot.data, 'base64'));

  ws.close();
}

main().catch(console.error);
