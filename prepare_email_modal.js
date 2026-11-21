const PORT = 9336;
const fs = require('fs');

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

  console.log('1. Clicking Export button to open modal...');
  await send('Runtime.evaluate', {
    expression: `(() => {
      const btn = [...document.querySelectorAll('button')].find(b => (b.innerText || '').includes('Export'));
      if (btn) btn.click();
    })()`
  });
  await sleep(1500);

  console.log('2. Clicking "Continue with Email"...');
  await send('Runtime.evaluate', {
    expression: `(() => {
      const btn = [...document.querySelectorAll('button')].find(b => (b.innerText || '').includes('Continue with Email'));
      if (btn) btn.click();
    })()`
  });
  await sleep(1500);

  const inputInfo = await send('Runtime.evaluate', {
    expression: `(() => {
      const input = document.querySelector('input[type="email"]');
      if (!input) return null;
      const r = input.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2, outer: input.outerHTML };
    })()`,
    returnByValue: true
  });
  console.log('Email input info:', inputInfo.result.value);

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('C:\\Users\\pc\\gta-web\\dl\\step_modal_ready.png', Buffer.from(shot.data, 'base64'));

  ws.close();
}

main().catch(console.error);
