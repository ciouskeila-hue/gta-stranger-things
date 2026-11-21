const fs = require('fs');
const PORT = 9336;

async function run() {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find(t => t.type === 'page' && /tripo3d/.test(t.url));
  const ws = new globalThis.WebSocket(page.webSocketDebuggerUrl);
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

  // Navigate to 3D workspace generate page directly
  console.log('Navigating to https://studio.tripo3d.ai/ ...');
  await send('Page.navigate', { url: 'https://studio.tripo3d.ai/' });
  await new Promise(r => setTimeout(r, 4000));

  // Find file input and upload Mike S1 groundtruth webp directly
  const doc = await send('DOM.getDocument', { depth: -1 });
  function findNode(node, predicate) {
    if (predicate(node)) return node;
    if (node.children) {
      for (const c of node.children) {
        const found = findNode(c, predicate);
        if (found) return found;
      }
    }
    return null;
  }
  const fileNode = findNode(doc.root, n => n.nodeName === 'INPUT' && n.attributes && n.attributes.includes('file'));
  console.log('File input node:', fileNode ? fileNode.nodeId : 'null');

  const absPath = "C:\\Program Files\\Netease\\GameViewer\\Download\\1000180250.webp";
  if (fileNode) {
    console.log('Setting file to genuine S1 Mike image:', absPath);
    await send('DOM.setFileInputFiles', {
      nodeId: fileNode.nodeId,
      files: [absPath]
    });
  }

  // Wait 4s for image thumbnail to upload
  await new Promise(r => setTimeout(r, 4000));

  // Dismiss any overlays
  await send('Runtime.evaluate', {
    expression: `(() => {
      [...document.querySelectorAll('div')].forEach(d => {
        if (d.innerText.includes('Limited-time Offer') || d.innerText.includes('Up to 60% OFF')) d.remove();
      });
    })()`
  });

  await new Promise(r => setTimeout(r, 1000));

  // Click Generate button
  const genBtn = await send('Runtime.evaluate', {
    expression: `(() => {
      const b = [...document.querySelectorAll('button')].find(el => (el.innerText||'').includes('Generate') || (el.innerText||'').includes('生成'));
      if (!b) return null;
      b.click();
      return b.innerText;
    })()`,
    returnByValue: true
  });
  console.log('Clicked Generate button:', genBtn.result.value);

  // Wait 5s
  await new Promise(r => setTimeout(r, 5000));

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_mike_s1_direct_gen.png', Buffer.from(shot.data, 'base64'));

  const curUrl = await send('Runtime.evaluate', { expression: 'location.href', returnByValue: true });
  console.log('Current URL after submit:', curUrl.result.value);

  ws.close();
}

run().catch(console.error);
