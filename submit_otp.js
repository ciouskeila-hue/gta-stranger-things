const fs = require('fs');
const PORT = 9336;

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function main() {
  const code = "467502";
  console.log(`Typing code ${code} into OTP boxes...`);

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

  const evalRes = await send('Runtime.evaluate', {
    expression: `(() => {
      const inputs = [...document.querySelectorAll('input')].filter(i => i.type !== 'file');
      const cells = inputs.filter(i => {
        const r = i.getBoundingClientRect();
        return r.width > 20 && r.width < 100 && r.height > 20;
      }).sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left);

      console.log('Found cells:', cells.length);
      const chars = ${JSON.stringify(code)}.split('');
      const valSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;

      cells.forEach((cell, idx) => {
        cell.focus();
        valSetter.call(cell, chars[idx]);
        cell.dispatchEvent(new Event('input', { bubbles: true, cancelable: true }));
        cell.dispatchEvent(new Event('change', { bubbles: true, cancelable: true }));
        cell.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, key: chars[idx] }));
      });
      return { count: cells.length };
    })()`,
    returnByValue: true
  });
  console.log('Eval result:', JSON.stringify(evalRes.result.value));

  await sleep(4000);
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('C:\\Users\\pc\\gta-web\\dl\\login_otp_submitted.png', Buffer.from(shot.data, 'base64'));

  ws.close();
}

main().catch(console.error);
