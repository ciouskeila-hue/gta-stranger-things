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

  // Allow browser downloads
  await send('Browser.setDownloadBehavior', {
    behavior: 'allow',
    downloadPath: 'C:\\Users\\pc\\gta-web\\dl',
    eventsEnabled: true
  });

  // Track network requests to capture GLB download URL
  await send('Network.enable');
  ws.addEventListener('message', ev => {
    const msg = JSON.parse(ev.data);
    if (msg.method === 'Network.responseReceived') {
      const url = msg.params.response.url;
      if (/glb|model|download|export|tripo/i.test(url)) {
        console.log('NETWORK RESPONSE:', url);
      }
    }
    if (msg.method === 'Page.downloadWillBegin') {
      console.log('DOWNLOAD WILL BEGIN:', msg.params.suggestedFilename, msg.params.url);
    }
  });

  console.log('Clicking final yellow Export button...');
  const res = await send('Runtime.evaluate', {
    expression: `(() => {
      const btn = [...document.querySelectorAll('button')].find(b => (b.innerText || '').includes('Export') && (b.innerText || '').includes('5'));
      if (btn) {
        btn.click();
        return { clicked: true, text: btn.innerText };
      }
      return { clicked: false };
    })()`,
    returnByValue: true
  });
  console.log('Click result:', JSON.stringify(res.result.value));

  // Wait 15 seconds to observe progress and download
  for (let i = 0; i < 15; i++) {
    await sleep(1000);
    process.stdout.write('.');
  }
  console.log('\nDone waiting!');

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('C:\\Users\\pc\\gta-web\\dl\\export_clicked_state.png', Buffer.from(shot.data, 'base64'));

  ws.close();
}

main().catch(console.error);
