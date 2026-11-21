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

  const absPath = "C:\\Program Files\\Netease\\GameViewer\\Download\\1000180250.webp";

  // Re-fetch document and find file input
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
  console.log('File node:', fileNode ? fileNode.nodeId : 'null');

  if (fileNode) {
    console.log('Setting file input files...');
    await send('DOM.setFileInputFiles', {
      nodeId: fileNode.nodeId,
      files: [absPath]
    });
  }

  // Also trigger change/input event on the input in page
  await send('Runtime.evaluate', {
    expression: `(() => {
      const i = document.querySelector('input[type="file"]');
      if (i) {
        i.dispatchEvent(new Event('change', { bubbles: true }));
        i.dispatchEvent(new Event('input', { bubbles: true }));
      }
    })()`
  });

  console.log('Waiting 5s for image thumbnail to show inside the upload box...');
  await new Promise(r => setTimeout(r, 5000));

  const shot1 = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_upload_check.png', Buffer.from(shot1.data, 'base64'));

  // Check if image preview is loaded inside the box
  const boxState = await send('Runtime.evaluate', {
    expression: `(() => {
      const box = document.querySelector('div[class*="upload"]') || document.body;
      const imgs = [...document.querySelectorAll('img')].map(i => ({
        src: i.src ? i.src.slice(0, 50) : '',
        w: i.naturalWidth,
        h: i.naturalHeight,
        rect: i.getBoundingClientRect()
      })).filter(i => i.rect.top > 200 && i.rect.top < 500);

      const genBtn = [...document.querySelectorAll('button')].find(b => (b.innerText||'').includes('Generate'));
      return {
        boxImgs: imgs,
        genBtnText: genBtn ? genBtn.innerText : null,
        genBtnRect: genBtn ? genBtn.getBoundingClientRect() : null
      };
    })()`,
    returnByValue: true
  });
  console.log('Box state:', JSON.stringify(boxState.result.value, null, 2));

  // Click Generate button
  const gb = boxState.result.value.genBtnRect;
  if (gb) {
    const cx = gb.left + gb.width / 2;
    const cy = gb.top + gb.height / 2;
    console.log(`Clicking Generate at ${cx}, ${cy}...`);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: cx, y: cy, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: cx, y: cy, button: 'left', clickCount: 1 });
  }

  await new Promise(r => setTimeout(r, 6000));

  const shot2 = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_after_s1_click.png', Buffer.from(shot2.data, 'base64'));

  const curUrl = await send('Runtime.evaluate', { expression: 'location.href', returnByValue: true });
  console.log('Current URL:', curUrl.result.value);

  ws.close();
}

run().catch(console.error);
