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

  // Set download behavior to allow automatic downloads to C:\Users\pc\gta-web\dl
  await send('Browser.setDownloadBehavior', {
    behavior: 'allow',
    downloadPath: 'C:\\Users\\pc\\gta-web\\dl',
    eventsEnabled: true
  });

  // Remove the onboarding overlay completely from DOM
  console.log('1. Removing onboarding overlay from DOM...');
  await send('Runtime.evaluate', {
    expression: `(() => {
      const modals = [...document.querySelectorAll('div')].filter(d => (d.innerText || '').includes('How do you create with Tripo?'));
      modals.forEach(m => {
        // find highest parent that is fixed or absolute full screen
        let cur = m;
        while (cur && cur.parentElement && cur.parentElement !== document.body) {
          if (getComputedStyle(cur.parentElement).position === 'fixed') {
            cur = cur.parentElement;
            break;
          }
          cur = cur.parentElement;
        }
        if (cur && cur.parentElement) cur.remove();
      });
      // also remove any fixed backdrop
      [...document.querySelectorAll('div')].filter(d => {
        const s = getComputedStyle(d);
        return s.position === 'fixed' && (s.backgroundColor.includes('rgba(0, 0, 0') || s.backdropFilter.includes('blur'));
      }).forEach(d => d.remove());
    })()`
  });
  await sleep(1000);

  // Click Export button
  console.log('2. Clicking Export button...');
  await send('Runtime.evaluate', {
    expression: `(() => {
      const expBtn = [...document.querySelectorAll('button')].find(b => (b.innerText || '').includes('Export'));
      if (expBtn) expBtn.click();
    })()`
  });
  await sleep(2000);

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('C:\\Users\\pc\\gta-web\\dl\\real_export_dialog.png', Buffer.from(shot.data, 'base64'));

  const exportOpts = await send('Runtime.evaluate', {
    expression: `(() => {
      return [...document.querySelectorAll('button, [role="button"]')].map(b => b.innerText.trim()).filter(Boolean);
    })()`,
    returnByValue: true
  });
  console.log('Buttons:', JSON.stringify(exportOpts.result.value));

  ws.close();
}

main().catch(console.error);
