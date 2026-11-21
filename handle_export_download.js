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

  // Dismiss "View Your Model" tooltip (click OK or X)
  console.log('1. Dismissing guide popups...');
  await send('Runtime.evaluate', {
    expression: `(() => {
      const okBtn = [...document.querySelectorAll('button')].find(b => (b.innerText || '').trim() === 'OK');
      if (okBtn) okBtn.click();
    })()`
  });
  await sleep(1000);

  // Dismiss "How do you create with Tripo?" modal
  console.log('2. Dismissing onboarding modal...');
  await send('Runtime.evaluate', {
    expression: `(() => {
      // Click Game Assets or Other or top right X
      const xBtn = [...document.querySelectorAll('button, div')].find(b => (b.innerText || '').trim() === '✕' || (b.innerText || '').trim() === '×');
      if (xBtn) xBtn.click();
      else {
        const gameOpt = [...document.querySelectorAll('div, span, button')].find(x => (x.innerText || '').includes('Game Assets'));
        if (gameOpt) gameOpt.click();
      }
    })()`
  });
  await sleep(1500);

  // Click Export button
  console.log('3. Clicking Export button...');
  await send('Runtime.evaluate', {
    expression: `(() => {
      const expBtn = [...document.querySelectorAll('button')].find(b => (b.innerText || '').includes('Export'));
      if (expBtn) expBtn.click();
    })()`
  });
  await sleep(2000);

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('C:\\Users\\pc\\gta-web\\dl\\export_dialog_opened.png', Buffer.from(shot.data, 'base64'));

  const exportDialogInfo = await send('Runtime.evaluate', {
    expression: `(() => {
      const btns = [...document.querySelectorAll('button')].map(b => b.innerText.trim()).filter(Boolean);
      return { btns, bodyText: document.body.innerText.slice(-2000) };
    })()`,
    returnByValue: true
  });
  console.log('Dialog buttons:', JSON.stringify(exportDialogInfo.result.value.btns));

  ws.close();
}

main().catch(console.error);
