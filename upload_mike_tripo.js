const fs = require('fs');
const PORT = 9336;

(async () => {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find(t => t.type === 'page' && /tripo3d/.test(t.url));
  if (!page) { console.log('no tripo page'); return; }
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
  await send('DOM.enable');

  // Go to homepage where the image upload input is
  console.log('Navigating to homepage https://studio.tripo3d.ai/ ...');
  await send('Page.navigate', { url: 'https://studio.tripo3d.ai/' });
  await new Promise(r => setTimeout(r, 4000));

  // Find file input element
  const fileInput = await send('Runtime.evaluate', {
    expression: `(() => {
      const input = document.querySelector('input[type="file"]');
      return input ? { tag: input.tagName, accept: input.accept } : null;
    })()`,
    returnByValue: true
  });
  console.log('File input found:', JSON.stringify(fileInput.result.value));

  // Use DOM.setFileInputFiles
  const doc = await send('DOM.getDocument');
  const node = await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: 'input[type="file"]' });
  console.log('Node ID for file input:', node.nodeId);

  const absPath = "C:\\Users\\pc\\gta-web\\dl\\mike_tripo_ref_standard.png";
  console.log('Setting file input to:', absPath);
  await send('DOM.setFileInputFiles', {
    nodeId: node.nodeId,
    files: [absPath]
  });

  await new Promise(r => setTimeout(r, 4000));

  const afterUpload = await send('Runtime.evaluate', {
    expression: `(() => {
      return {
        url: location.href,
        buttons: [...document.querySelectorAll('button')].map(b => (b.innerText||'').trim()).filter(Boolean).slice(0, 15)
      };
    })()`,
    returnByValue: true
  });
  console.log('After upload state:', JSON.stringify(afterUpload.result.value, null, 2));

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_uploaded.png', Buffer.from(shot.data, 'base64'));

  ws.close();
})().catch(console.error);
