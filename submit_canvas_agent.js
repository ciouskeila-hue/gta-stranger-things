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

  // Find the file input in the chat box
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
  const fileNodes = [];
  function collect(node) {
    if (node.nodeName === 'INPUT' && node.attributes && node.attributes.includes('file')) {
      fileNodes.push(node);
    }
    if (node.children) node.children.forEach(collect);
  }
  collect(doc.root);
  console.log('Found file inputs:', fileNodes.length);

  // Set Mike S1 face crop to the file input
  const absPath = "C:\\Users\\pc\\gta-web\\dl\\mike_s1_face_crop.png";
  if (fileNodes.length > 0) {
    const lastNode = fileNodes[fileNodes.length - 1];
    console.log(`Setting file to node ${lastNode.nodeId}...`);
    await send('DOM.setFileInputFiles', {
      nodeId: lastNode.nodeId,
      files: [absPath]
    });
  }

  await new Promise(r => setTimeout(r, 2000));

  // Find chat textarea or input
  const chatInput = await send('Runtime.evaluate', {
    expression: `(() => {
      const ta = document.querySelector('textarea, div[contenteditable="true"]') ||
                 [...document.querySelectorAll('input')].find(i => i.placeholder && i.placeholder.includes('idea'));
      if (!ta) return null;
      const r = ta.getBoundingClientRect();
      return { tag: ta.tagName, x: r.left + r.width/2, y: r.top + r.height/2 };
    })()`,
    returnByValue: true
  });
  console.log('Chat input:', JSON.stringify(chatInput.result.value));

  if (chatInput.result.value) {
    const { x, y } = chatInput.result.value;
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
    await new Promise(r => setTimeout(r, 200));

    // Type the prompt to generate Mike's standard A-pose full body reference
    const prompt = "Generate a standard 3D character design reference sheet for this character: full body front view standing in a natural relaxed A-pose, arms slightly away from sides with hands open, legs straight shoulder-width apart. Boy from Stranger Things Season 1, 12 years old, messy black bowl cut hair, wearing beige-brown collared jacket, striped polo shirt, dark jeans, white sneakers. Clean white background, neutral lighting, orthographic character reference, symmetric standing pose.";
    console.log('Inserting prompt...');
    await send('Input.insertText', { text: prompt });
    await new Promise(r => setTimeout(r, 500));

    // Click submit button (the arrow icon at bottom right of chat: x: 1849, y: 893)
    console.log('Clicking send arrow at 1849, 893...');
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 1849, y: 893, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 1849, y: 893, button: 'left', clickCount: 1 });
  }

  await new Promise(r => setTimeout(r, 6000));

  await send('Page.enable');
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_canvas_submitted.png', Buffer.from(shot.data, 'base64'));

  ws.close();
})().catch(console.error);
