const fs = require('fs');
const PORT = 9336;

(async () => {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find(t => t.type === 'page' && /canvas/.test(t.url));
  if (!page) { console.log('no canvas page'); return; }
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

  // Find file inputs in canvas
  const doc = await send('DOM.getDocument', { depth: -1 });
  const fileNodes = [];
  function collect(node) {
    if (node.nodeName === 'INPUT' && node.attributes && node.attributes.includes('file')) {
      fileNodes.push(node);
    }
    if (node.children) node.children.forEach(collect);
  }
  collect(doc.root);
  console.log('File inputs in canvas:', fileNodes.length);

  const absPath = "C:\\Users\\pc\\gta-web\\dl\\mike_s1_groundtruth.png";
  if (fileNodes.length > 0) {
    const node = fileNodes[fileNodes.length - 1];
    console.log(`Setting file to node ${node.nodeId}...`);
    await send('DOM.setFileInputFiles', {
      nodeId: node.nodeId,
      files: [absPath]
    });
  }

  await new Promise(r => setTimeout(r, 2000));

  // Focus chat input
  const chatInput = await send('Runtime.evaluate', {
    expression: `(() => {
      const ta = document.querySelector('div[contenteditable="true"], textarea');
      if (!ta) return null;
      ta.focus();
      const r = ta.getBoundingClientRect();
      return { x: r.left + r.width/2, y: r.top + r.height/2 };
    })()`,
    returnByValue: true
  });
  console.log('Chat input:', JSON.stringify(chatInput.result.value));

  if (chatInput.result.value) {
    // Prompt to convert to standard A-pose with arms away from torso and clean white background
    const prompt = "Generate a standard 3D character reference sheet from this exact image: character standing in a standard A-pose with arms spread 35 degrees away from the torso, hands open with fingers relaxed, legs straight shoulder-width apart, facing directly forward. Keep the exact character face, hair, and clothing from the reference (blue/yellow/gray striped polo shirt, dark olive pants, dark shoes). Isolated on a plain neutral gray or white background, full body head to toe, symmetrical pose for 3D modeling and rigging.";
    await send('Input.insertText', { text: prompt });
    await new Promise(r => setTimeout(r, 500));

    // Press Enter to submit
    console.log('Pressing Enter to submit prompt...');
    await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', windowsVirtualKeyCode: 13, code: 'Enter', key: 'Enter', text: '\r', unmodifiedText: '\r' });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', windowsVirtualKeyCode: 13, code: 'Enter', key: 'Enter', text: '\r', unmodifiedText: '\r' });
  }

  await new Promise(r => setTimeout(r, 6000));
  await send('Page.enable');
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_canvas_apose_task.png', Buffer.from(shot.data, 'base64'));

  ws.close();
})().catch(console.error);
