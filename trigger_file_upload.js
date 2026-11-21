const fs = require('fs');
const PORT = 9336;

(async () => {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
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
  await send('DOM.enable');

  const fileInput = await send('Runtime.evaluate', {
    expression: `(() => {
      const i = document.querySelector('input[type="file"]');
      if (!i) return null;
      const r = i.getBoundingClientRect();
      return { id: i.id, className: i.className, r: { left: r.left, top: r.top, w: r.width, h: r.height } };
    })()`,
    returnByValue: true
  });
  console.log('FileInput info:', JSON.stringify(fileInput.result.value));

  // Find DOM nodeId properly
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
  const targetNode = findNode(doc.root, n => n.nodeName === 'INPUT' && n.attributes && n.attributes.includes('file'));
  console.log('Target input node:', targetNode ? targetNode.nodeId : 'none');

  if (targetNode) {
    const absPath = "C:\\Users\\pc\\gta-web\\dl\\mike_tripo_ref_standard.png";
    console.log('Setting files on node:', targetNode.nodeId);
    await send('DOM.setFileInputFiles', {
      nodeId: targetNode.nodeId,
      files: [absPath]
    });

    // Also trigger change event via dispatch
    await send('Runtime.evaluate', {
      expression: `(() => {
        const i = document.querySelector('input[type="file"]');
        if (i) {
          i.dispatchEvent(new Event('change', { bubbles: true }));
          i.dispatchEvent(new Event('input', { bubbles: true }));
        }
      })()`
    });
  }

  await new Promise(r => setTimeout(r, 4000));
  await send('Page.enable');
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_after_file_set.png', Buffer.from(shot.data, 'base64'));

  ws.close();
})().catch(console.error);
