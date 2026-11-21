// Upload a reference image into the Tripo Studio composer.
//   node tripo_upload.js <image.png> [port]
//
// The composer has a hidden <input type=file>; CDP's DOM.setFileInputFiles is
// the only way to drive it (a synthetic DataTransfer cannot attach a real
// file to a React uploader).
const fs = require('fs');
const path = require('path');

const PORT = +(process.argv[3] || process.env.CDP_PORT || 9335);
const file = path.resolve(process.argv[2]);

async function main() {
  if (!fs.existsSync(file)) throw new Error('missing ' + file);
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find(t => t.type === 'page' && /studio\.tripo3d/.test(t.url));
  if (!page) throw new Error('no tripo page');

  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const my = ++id;
    const on = ev => {
      const m = JSON.parse(ev.data);
      if (m.id !== my) return;
      ws.removeEventListener('message', on);
      m.error ? reject(new Error(JSON.stringify(m.error))) : resolve(m.result);
    };
    ws.addEventListener('message', on);
    ws.send(JSON.stringify({ id: my, method, params }));
    setTimeout(() => reject(new Error('timeout ' + method)), 60000);
  });

  await send('Runtime.enable');
  await send('DOM.enable');

  const doc = await send('DOM.getDocument', { depth: -1, pierce: true });
  const q = await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: 'input[type=file]' });
  if (!q.nodeId) throw new Error('no file input');
  await send('DOM.setFileInputFiles', { nodeId: q.nodeId, files: [file] });
  console.log('uploaded', path.basename(file), 'to', page.url);

  // give the React uploader a moment, then report what it made of it
  await new Promise(r => setTimeout(r, 4000));
  const out = await send('Runtime.evaluate', {
    expression: `(() => {
      const txt = document.body.innerText;
      const btns = [...document.querySelectorAll('button')].map(b => b.innerText.trim()).filter(Boolean);
      return { thumbs: document.querySelectorAll('img[src^="blob:"],img[src^="data:"]').length,
               btns: btns.slice(0, 20), tail: txt.slice(-400) };
    })()`,
    returnByValue: true,
  });
  console.log(JSON.stringify(out.result.value, null, 1));
  ws.close();
  process.exit(0);
}
main().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });