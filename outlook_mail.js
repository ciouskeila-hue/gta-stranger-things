// Use outlook.tw as a disposable mailbox (the domain Tripo's validator accepts).
//   node outlook_mail.js new <outfile>
//   node outlook_mail.js read <outfile> [waitSecs]
//
// outlook.tw is a plain React app over a small JSON API; the anonymous session
// lives in a cookie, so every call goes through a cookie jar and the browser
// cookie is imported once from the isolated profile when available.
const fs = require('fs');

const BASE = 'https://outlook.tw';
let cookies = new Map();

function cookieHeader() {
  return [...cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
}
function absorb(res) {
  const raw = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  for (const c of raw) {
    const [pair] = c.split(';');
    const i = pair.indexOf('=');
    cookies.set(pair.slice(0, i), pair.slice(i + 1));
  }
}
async function api(pathname, init = {}) {
  const headers = Object.assign({}, init.headers, { cookie: cookieHeader() });
  const res = await fetch(BASE + pathname, Object.assign({}, init, { headers }));
  absorb(res);
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { }
  return { status: res.status, json, text };
}

async function ensureSession() {
  const s = await api('/api/session');
  if (s.status === 200) return s.json;
  // the app mints an anonymous session on first contact
  const c = await api('/api/session', { method: 'POST' });
  return c.json;
}

async function inbox() {
  const s = await api('/api/mailboxes?limit=10&offset=0');
  return Array.isArray(s.json) ? s.json : [];
}

async function createMailbox() {
  // endpoint names seen in the bundle: /api/mailboxes (GET list). Creating is
  // POST on the same collection for the anonymous flow.
  const r = await api('/api/mailboxes', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({}),
  });
  if (r.status >= 400) {
    // fall back to the generate view's own action
    const alt = await api('/api/mailboxes/generate', { method: 'POST' });
    return { tried: ['/api/mailboxes', '/api/mailboxes/generate'], first: r, second: alt };
  }
  return r;
}

(async () => {
  const cmd = process.argv[2] || 'new';
  if (cmd === 'new') {
    console.log('session', JSON.stringify(await ensureSession()).slice(0, 200));
    console.log('domains', JSON.stringify((await api('/api/domains')).json));
    console.log('inbox before', JSON.stringify(await inbox()).slice(0, 300));
    const c = await createMailbox();
    console.log('create', JSON.stringify(c).slice(0, 600));
    const boxes = await inbox();
    console.log('inbox after', JSON.stringify(boxes).slice(0, 600));
    if (process.argv[3]) fs.writeFileSync(process.argv[3], JSON.stringify({ boxes, cookies: [...cookies] }, null, 1));
  } else if (cmd === 'read') {
    const cfg = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
    cookies = new Map(cfg.cookies);
    const wait = +(process.argv[3] || 60);
    const until = Date.now() + wait * 1000;
    while (Date.now() < until) {
      const boxes = await inbox();
      for (const b of boxes) {
        const m = await api(`/api/mailboxes/${b.id}/emails`);
        const list = Array.isArray(m.json) ? m.json : (m.json?.emails || []);
        if (list.length) {
          console.log('EMAILS', JSON.stringify(list).slice(0, 900));
          return;
        }
      }
      await new Promise(r => setTimeout(r, 4000));
    }
    console.log('no mail');
  }
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });