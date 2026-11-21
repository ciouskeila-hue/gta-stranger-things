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

  // Close the Guide box (click X at top right of purple box: around x: 802, y: 346 on 1920x1080)
  // Let's find all close SVGs/buttons
  console.log('1. Closing Guide and Modal...');
  await send('Runtime.evaluate', {
    expression: `(() => {
      // Find all elements that look like close icons or X
      const all = [...document.querySelectorAll('*')];
      const closeButtons = all.filter(el => {
        const cl = el.className || '';
        return (typeof cl === 'string' && (cl.includes('close') || cl.includes('i-ri:close-line') || cl.includes('i-tripo:close')));
      });
      closeButtons.forEach(b => b.click());

      // Also click the modal close button at top right
      const topClose = document.querySelector('div[class*="rounded-full"][class*="bg-white"]');
      if (topClose) topClose.click();
    })()`
  });
  await sleep(1000);

  // Click Game Assets option in the modal to advance/close it
  console.log('2. Clicking Game Assets option...');
  await send('Runtime.evaluate', {
    expression: `(() => {
      const target = [...document.querySelectorAll('*')].find(el => el.innerText && el.innerText.trim() === 'Game Assets');
      if (target) {
        target.click();
        if (target.parentElement) target.parentElement.click();
      }
    })()`
  });
  await sleep(1500);

  // If there is a next/submit button, click it
  await send('Runtime.evaluate', {
    expression: `(() => {
      const btn = [...document.querySelectorAll('button')].find(b => {
        const t = (b.innerText || '').toLowerCase();
        return t.includes('continue') || t.includes('next') || t.includes('confirm') || t.includes('start') || t.includes('done');
      });
      if (btn) btn.click();
    })()`
  });
  await sleep(1500);

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('C:\\Users\\pc\\gta-web\\dl\\modal_dismissed.png', Buffer.from(shot.data, 'base64'));
  console.log('Done dismissing!');

  ws.close();
}

main().catch(console.error);
