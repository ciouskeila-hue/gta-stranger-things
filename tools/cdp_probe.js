// Drive a real Edge over CDP: navigate, wait for the JS challenge to settle,
// then report what the page actually IS. Cloudflare answers a plain HTTP client
// with 202 and an empty body; only a browser executes the challenge and gets
// the real document. That distinction is the whole point of this script.
//
// usage: node cdp_probe.js <url> [port] [--shot path.png]
const http = require('http');
const fs = require('fs');

const url = process.argv[2];
const port = process.argv[3] && !process.argv[3].startsWith('--') ? process.argv[3] : '9333';
const shotIdx = process.argv.indexOf('--shot');
const shot = shotIdx > 0 ? process.argv[shotIdx + 1] : null;

function getJSON(path) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port, path }, r => {
      let b = '';
      r.on('data', c => (b += c));
      r.on('end', () => { try { res(JSON.parse(b)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

async function newTab(target) {
  return new Promise((res, rej) => {
    const req = http.request({
      host: '127.0.0.1', port, method: 'PUT',
      path: '/json/new?' + encodeURIComponent(target),
    }, r => {
      let b = '';
      r.on('data', c => (b += c));
      r.on('end', () => { try { res(JSON.parse(b)); } catch (e) { rej(e); } });
    });
    req.on('error', rej);
    req.end();
  });
}

function wsConnect(wsUrl) {
  return new Promise((res, rej) => {
    const WebSocket = require('ws');
    const w = new WebSocket(wsUrl, { perMessageDeflate: false });
    w.on('open', () => res(w));
    w.on('error', rej);
  });
}

(async () => {
  const tab = await newTab(url);
  let WebSocket;
  try { WebSocket = require('ws'); } catch (e) { console.log('NO ws MODULE'); process.exit(2); }
  const w = await wsConnect(tab.webSocketDebuggerUrl);

  let id = 0;
  const pending = new Map();
  w.on('message', m => {
    const d = JSON.parse(m);
    if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); }
  });
  const send = (method, params) => new Promise(r => {
    const i = ++id;
    pending.set(i, r);
    w.send(JSON.stringify({ id: i, method, params: params || {} }));
  });

  await send('Page.enable');
  await send('Runtime.enable');

  // Give the page time to clear any interstitial. Cloudflare's challenge is a
  // few seconds of JS, not a redirect, so a fixed wait is honest here.
  await new Promise(r => setTimeout(r, 12000));

  const ev = async expr => {
    const r = await send('Runtime.evaluate', {
      expression: expr, returnByValue: true, awaitPromise: true,
    });
    return r.result && r.result.result ? r.result.result.value : null;
  };

  const info = await ev(`JSON.stringify({
    href: location.href,
    title: document.title,
    len: document.documentElement.outerHTML.length,
    text: (document.body ? document.body.innerText : '').slice(0, 600)
  })`);

  console.log('--- ' + url);
  console.log(info);

  if (shot) {
    const cap = await send('Page.captureScreenshot', { format: 'png' });
    if (cap.result && cap.result.data) {
      fs.writeFileSync(shot, Buffer.from(cap.result.data, 'base64'));
      console.log('shot -> ' + shot);
    }
  }
  w.close();
  process.exit(0);
})().catch(e => { console.log('ERR ' + e.message); process.exit(1); });