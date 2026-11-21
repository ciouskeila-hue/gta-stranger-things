// Minimal CDP driver over the DevTools WebSocket.
//   node cdp.js eval "<js>"
//   node cdp.js targets
//   node cdp.js shot <out.png>
//   node cdp.js nav <url>
//
// Uses Node's built-in global WebSocket (Node >= 22); no npm install needed.
const PORT = +(process.env.CDP_PORT || 9222);
const OUT = [];

async function listTargets() {
  const r = await fetch(`http://127.0.0.1:${PORT}/json/list`);
  return r.json();
}

function pickPage(targets, match) {
  const pages = targets.filter(t => t.type === 'page' && t.webSocketDebuggerUrl);
  if (match) {
    // match a target id as well as url/title: with several game tabs open the
    // title is ambiguous and picking pages[0] silently drives the wrong tab
    const m = pages.find(p => p.id === match)
           || pages.find(p => (p.url + ' ' + p.title).toLowerCase().includes(match.toLowerCase()));
    if (m) return m;
    throw new Error(`no target matches CDP_MATCH=${match} (have: ${pages.map(p => p.id.slice(0, 8) + ' ' + p.title).join(' | ')})`);
  }
  return pages[0];
}

class Cdp {
  constructor(url) { this.url = url; this.id = 0; this.pending = new Map(); }
  connect() {
    return new Promise((res, rej) => {
      this.ws = new WebSocket(this.url);
      this.ws.onopen = () => res();
      this.ws.onerror = e => rej(new Error('ws error: ' + (e.message || e.type)));
      this.ws.onmessage = ev => {
        const msg = JSON.parse(ev.data);
        if (msg.id && this.pending.has(msg.id)) {
          const { resolve, reject } = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result);
        }
      };
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
      setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error('timeout: ' + method));
        }
      }, 60000);
    });
  }
  async eval(expr) {
    const r = await this.send('Runtime.evaluate', {
      expression: expr, returnByValue: true, awaitPromise: true,
      userGesture: true,
    });
    if (r.exceptionDetails) {
      throw new Error('JS: ' + (r.exceptionDetails.exception?.description ||
                                r.exceptionDetails.text));
    }
    return r.result.value;
  }
  close() { try { this.ws.close(); } catch {} }
}

async function main() {
  const [cmd, arg] = process.argv.slice(2);

  if (cmd === 'targets') {
    const t = await listTargets();
    for (const x of t) console.log(`${x.type}\t${x.title}\t${x.url}`);
    return;
  }

  const targets = await listTargets();
  const page = pickPage(targets, process.env.CDP_MATCH);
  if (!page) throw new Error('no page target found');

  const cdp = new Cdp(page.webSocketDebuggerUrl);
  await cdp.connect();
  await cdp.send('Runtime.enable');

  try {
    if (cmd === 'eval') {
      const v = await cdp.eval(arg);
      console.log(typeof v === 'string' ? v : JSON.stringify(v, null, 2));
    } else if (cmd === 'nav') {
      await cdp.send('Page.enable');
      await cdp.send('Page.navigate', { url: arg });
      console.log('navigated -> ' + arg);
    } else if (cmd === 'shot') {
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
      require('fs').writeFileSync(arg || 'cdp.png', Buffer.from(data, 'base64'));
      console.log('wrote ' + (arg || 'cdp.png'));
    } else {
      console.error('usage: cdp.js targets | eval <js> | shot <file> | nav <url>');
      process.exitCode = 2;
    }
  } finally {
    cdp.close();
  }
}

// The open WebSocket keeps Node's event loop alive; exit explicitly so a
// one-shot eval does not hang the shell for a minute after printing.
main().then(
  () => process.exit(0),
  e => { console.error('FAIL: ' + e.message); process.exit(1); });
