const fs = require('fs');
const PORT = 9336;

(async () => {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find(t => t.type === 'page' && /canvas/.test(t.url));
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
  await send('DOM.enable');

  // Convert webp to PNG in browser canvas and save to disk
  const absWebp = 'C:/Users/pc/gta-web/dl/mike_s1_photo.webp';
  const fileData = fs.readFileSync(absWebp).toString('base64');

  const pngBase64 = await send('Runtime.evaluate', {
    expression: `(async () => {
      return new Promise((resolve) => {
        const img = new Image();
        img.onload = () => {
          const c = document.createElement('canvas');
          c.width = img.naturalWidth;
          c.height = img.naturalHeight;
          const ctx = c.getContext('2d');
          ctx.drawImage(img, 0, 0);
          resolve(c.toDataURL('image/png'));
        };
        img.src = 'data:image/webp;base64,' + ${JSON.stringify(fileData)};
      });
    })()`,
    awaitPromise: true,
    returnByValue: true
  });

  const b64 = pngBase64.result.value.replace(/^data:image\/png;base64,/, '');
  const outPng = 'C:/Users/pc/gta-web/dl/mike_s1_photo.png';
  fs.writeFileSync(outPng, Buffer.from(b64, 'base64'));
  console.log('Saved converted PNG to:', outPng, 'size:', fs.statSync(outPng).size);

  // Upload this exact Mike S1 photo into Canvas chat input
  const doc = await send('DOM.getDocument', { depth: -1 });
  const fileNodes = [];
  function collect(node) {
    if (node.nodeName === 'INPUT' && node.attributes && node.attributes.includes('file')) {
      fileNodes.push(node);
    }
    if (node.children) node.children.forEach(collect);
  }
  collect(doc.root);

  if (fileNodes.length > 0) {
    const node = fileNodes[fileNodes.length - 1];
    console.log(`Setting file to node ${node.nodeId}...`);
    await send('DOM.setFileInputFiles', {
      nodeId: node.nodeId,
      files: [outPng]
    });
  }

  await new Promise(r => setTimeout(r, 2000));

  // Focus and prompt to generate standard standing A-pose 3D reference
  const chatInput = await send('Runtime.evaluate', {
    expression: `(() => {
      const ta = document.querySelector('div[contenteditable="true"], textarea');
      if (!ta) return null;
      ta.focus();
      return true;
    })()`,
    returnByValue: true
  });

  if (chatInput.result.value) {
    const prompt = "Use this exact character photo of Mike Wheeler (Stranger Things Season 1) to generate a clean, studio full-body 3D character design reference sheet: standing in a relaxed standard A-pose with arms held 35 degrees away from torso, open hands facing forward, feet shoulder-width apart, facing directly at the camera. Exactly preserve his face, messy dark bowl cut, blue and yellow striped polo shirt, dark olive cargo trousers and sneakers. Plain neutral studio background with soft lighting, orthographic full-length character turnaround reference for 3D modeling and rigging.";
    console.log('Inserting A-pose reference prompt...');
    await send('Input.insertText', { text: prompt });
    await new Promise(r => setTimeout(r, 500));

    console.log('Submitting via Enter...');
    await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', windowsVirtualKeyCode: 13, code: 'Enter', key: 'Enter', text: '\r', unmodifiedText: '\r' });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', windowsVirtualKeyCode: 13, code: 'Enter', key: 'Enter', text: '\r', unmodifiedText: '\r' });
  }

  await new Promise(r => setTimeout(r, 6000));

  await send('Page.enable');
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_canvas_mike_s1_submitted.png', Buffer.from(shot.data, 'base64'));

  ws.close();
})().catch(console.error);
