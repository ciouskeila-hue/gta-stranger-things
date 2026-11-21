// Render a grid of model files to a PNG using headless Edge over CDP, then
// write the image locally. Screenshots are used instead of canvas.toDataURL
// because the page runs in headless "new" mode where the readback path is
// unstable for large canvases.
//
//   node shoot.js <out.png> <url> [viewportW] [viewportH]
const fs = require('fs');
const http = require('http');

const PORT = 9334;

async function listTargets() {
  const r = await fetch(`http://127.0.0.1:${PORT}/json/list`);
  return r.json();
}

class Cdp {
  constructor(url) { this.url = url; this.id = 0; this.pending = new Map(); }
  connect() {
    return new Promise((res, rej) => {
      this.ws = new WebSocket(this.url);
      this.ws.onopen = () => res();
      this.ws.onerror = e => rej(new Error('ws error'));
      this.ws.onmessage = ev => {
        const msg = JSON.parse(ev.data);
        if (msg.id && this.pending.has(msg.id)) {
          const { resolve, reject } = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result);
        } else if (msg.method === 'Runtime.consoleAPICalled') {
          const text = (msg.params.args || []).map(a => a.value !== undefined ? String(a.value) : '').join(' ');
          if (text) console.log('[page] ' + text);
        } else if (msg.method === 'Runtime.exceptionThrown') {
          console.error('[page-exc] ' + JSON.stringify(msg.params.exceptionDetails.text));
          const d = msg.params.exceptionDetails.exception && msg.params.exceptionDetails.exception.description;
          if (d) console.error('[page-exc] ' + d.split('\n').slice(0, 6).join('\n'));
        }
      };
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
      setTimeout(() => { if (this.pending.has(id)) { this.pending.delete(id); reject(new Error('timeout: ' + method)); } }, 300000);
    });
  }
  async eval(expr) {
    const r = await this.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error('JS: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
    return r.result.value;
  }
  close() { try { this.ws.close(); } catch {} }
}

(async () => {
  const [out, url, wArg, hArg] = process.argv.slice(2);
  const w = +(wArg || 1280), h = +(hArg || 900);
  const targets = (await listTargets()).filter(t => t.type === 'page' && t.webSocketDebuggerUrl);
  const page = targets.find(t => /treeview|about:blank/.test(t.url)) || targets[0];
  if (!page) throw new Error('no page');

  const cdp = new Cdp(page.webSocketDebuggerUrl);
  await cdp.connect();
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
  await cdp.send('Page.navigate', { url });
  // wait for load, then for the page's own render hook
  for (let i = 0; i < 600; i++) {
    await new Promise(r => setTimeout(r, 250));
    const ready = await cdp.eval('document.readyState === "complete"').catch(() => false);
    if (ready) break;
  }
  const ok = await cdp.eval('(async () => { if (!window.__renderGrid) return "no hook"; await window.__renderGrid(); return "done"; })()');
  if (ok !== 'done') throw new Error('render: ' + ok);
  const errs = await cdp.eval('window.__errors || []');
  const boxes = await cdp.eval('window.__boxes || []');
  const tris = await cdp.eval('window.__tris || []');
  const canvasW = await cdp.eval('document.querySelector("canvas").width');
  const canvasH = await cdp.eval('document.querySelector("canvas").height');
  // size the viewport to the canvas and screenshot the canvas element
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: canvasW, height: canvasH, deviceScaleFactor: 1, mobile: false });
  await new Promise(r => setTimeout(r, 500));
  const shot = await cdp.send('Page.captureScreenshot', {
    format: 'png',
    clip: { x: 0, y: 0, width: canvasW, height: canvasH, scale: 1 },
    captureBeyondViewport: true,
  });
  fs.writeFileSync(out, Buffer.from(shot.data, 'base64'));
  console.log(JSON.stringify({ out, errors: errs, boxes, tris }, null, 1));
  cdp.close();
  process.exit(0);
})().catch(e => { console.error('FAIL: ' + e.message); process.exit(1); });