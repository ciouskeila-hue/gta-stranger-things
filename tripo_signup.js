// One-shot Tripo account signup, driven over CDP.
//   node tripo_signup.js [--port 9336] [--profile edge_tripo2] [--keep]
//
// What it does, in order:
//   1. launch an isolated Edge profile on the given port (unless alive already)
//   2. create a disposable mailbox Tripo will accept (guerrilla mail)
//   3. open the login dialog, choose email-code login, submit the address
//   4. poll the inbox for the 6-digit code, type it, submit
//   5. report the logged-in account and its credit balance
//
// Everything it learns (mailbox, profile, port, account) is written to
// dl/tripo_account_<port>.json so later runs and the generation script can
// reuse the same session.
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf('--' + name);
  return i >= 0 ? args[i + 1] : def;
};
const PORT = +(opt('port', 9336));
const PROFILE = path.resolve(opt('profile', 'edge_tripo2'));
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const STATE = path.resolve(`dl/tripo_account_${PORT}.json`);
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ---------------------------------------------------------------- CDP client
async function connect() {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find(t => t.type === 'page' && /tripo3d/.test(t.url)) ||
               list.find(t => t.type === 'page');
  if (!page) throw new Error('no page on ' + PORT);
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
  const expr = async code => {
    const r = await send('Runtime.evaluate', { expression: code, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 400));
    return r.result.value;
  };
  await send('Runtime.enable');
  await send('Page.enable');
  return { send, expr, close: () => ws.close() };
}

async function launch() {
  try {
    const v = await fetch(`http://127.0.0.1:${PORT}/json/version`);
    if (v.ok) return 'already running';
  } catch { }
  await new Promise((res, rej) => execFile(EDGE, [
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${PROFILE}`,
    '--proxy-server=http://127.0.0.1:7897',
    '--proxy-bypass-list=127.0.0.1;localhost',
    '--no-first-run', '--no-default-browser-check',
    'https://studio.tripo3d.ai/',
  ], err => err ? rej(err) : res()));
  for (let i = 0; i < 30; i++) {
    await sleep(1000);
    try { const v = await fetch(`http://127.0.0.1:${PORT}/json/version`); if (v.ok) return 'launched'; } catch { }
  }
  throw new Error('edge did not come up on ' + PORT);
}

// ------------------------------------------------------------------- helpers
const VIS = `const vis = el => { const r = el.getBoundingClientRect();
  const s = getComputedStyle(el);
  return r.width > 4 && r.height > 4 && s.visibility !== 'hidden' && s.display !== 'none'; };`;

async function clickByText(cdp, text) {
  return cdp.expr(`(() => { ${VIS}
    const want = ${JSON.stringify(text)};
    const cands = [...document.querySelectorAll('button, a, div[role=button], span, li')]
      .filter(vis).filter(el => (el.innerText || '').replace(/\\s+/g, ' ').trim() === want);
    const el = cands.sort((a, b) => {
      const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
      return ra.width * ra.height - rb.width * rb.height; })[0];
    if (!el) return { clicked: false };
    el.scrollIntoView({ block: 'center' }); el.click();
    return { clicked: true, tag: el.tagName };
  })()`);
}

async function openLogin(cdp) {
  // already signed in?
  const state = await cdp.expr(`(() => { ${VIS}
    const t = document.body.innerText;
    const btn = [...document.querySelectorAll('button, a')].filter(vis)
      .map(b => (b.innerText || '').trim()).find(s => /注册\\/登录|登录|Sign in/i.test(s));
    return { needsLogin: !!btn, btn: btn || null,
             text: t.replace(/\\s+/g, ' ').slice(0, 200) };
  })()`);
  if (!state.needsLogin) return { already: true };
  await clickByText(cdp, '注册/登录');
  await sleep(2500);
  return { already: false };
}

// ---------------------------------------------------------------- login steps
async function submitEmail(cdp, address) {
  return cdp.expr(`(() => {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    const box = [...document.querySelectorAll('input')].find(i =>
      i.type === 'email' && i.getBoundingClientRect().width > 100);
    if (!box) return { ok: false, why: 'no email input' };
    setter.call(box, ${JSON.stringify(address)});
    box.dispatchEvent(new Event('input', { bubbles: true }));
    box.dispatchEvent(new Event('change', { bubbles: true }));
    box.focus();
    const btns = [...document.querySelectorAll('button')]
      .filter(b => b.getBoundingClientRect().width > 100);
    const r0 = box.getBoundingClientRect();
    const near = btns.map(b => ({ b, r: b.getBoundingClientRect() }))
      .filter(o => o.r.top > r0.top && o.r.top < r0.bottom + 160)
      .sort((a, c) => a.r.top - c.r.top)[0];
    if (!near) return { ok: false, why: 'no send button', seen: btns.map(b => b.innerText) };
    near.b.click();
    return { ok: true, clicked: (near.b.innerText || '').trim() };
  })()`);
}

async function submitCode(cdp, code) {
  return cdp.expr(`(() => {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    const boxes = [...document.querySelectorAll('input')].filter(i =>
      i.getBoundingClientRect().width > 8 && i.type !== 'file' && i.type !== 'search');
    // code entry is either one box or N single-char boxes
    const wide = boxes.filter(i => i.getBoundingClientRect().width > 300);
    if (wide.length) {
      setter.call(wide[0], ${JSON.stringify(code)});
      wide[0].dispatchEvent(new Event('input', { bubbles: true }));
    } else {
      const chars = ${JSON.stringify(code)}.split('');
      const cells = boxes.filter(i => i.getBoundingClientRect().width <= 60)
        .sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left);
      cells.forEach((c, k) => {
        if (k >= chars.length) return;
        setter.call(c, chars[k]);
        c.dispatchEvent(new Event('input', { bubbles: true }));
        c.dispatchEvent(new Event('change', { bubbles: true }));
      });
    }
    const btns = [...document.querySelectorAll('button')].filter(b => b.getBoundingClientRect().width > 80);
    const go = btns.find(b => /登录|验证|提交|确认|继续|Next|Verify/i.test(b.innerText || ''))
            || btns[btns.length - 1];
    if (go) go.click();
    return { ok: true, boxes: boxes.length, clicked: go ? (go.innerText || '').trim() : null };
  })()`);
}

// ------------------------------------------------------------------- mailbox
async function newMailbox() {
  const r = await fetch('https://api.guerrillamail.com/ajax.php?f=get_email_address&lang=en');
  const j = await r.json();
  return { kind: 'guerrilla', address: j.email_addr, sid: j.sid_token, created: new Date().toISOString() };
}

async function pollCode(box, waitSec = 150) {
  const deadline = Date.now() + waitSec * 1000;
  let seen = null;
  while (Date.now() < deadline) {
    try {
      const u = 'https://api.guerrillamail.com/ajax.php?f=check_email&seq=0&sid_token=' + box.sid;
      const j = await (await fetch(u)).json();
      const list = j.list || [];
      if (list.length && list[0].mail_id !== seen) {
        seen = list[0].mail_id;
        const m = await (await fetch(
          `https://api.guerrillamail.com/ajax.php?f=fetch_email&email_id=${seen}&sid_token=${box.sid}`)).json();
        const body = ((m.mail_body || '') + ' ' + (m.mail_subject || '')).replace(/<[^>]+>/g, ' ');
        const codes = body.match(/(?<!\\d)(\\d{6})(?!\\d)/g) || body.match(/(?<!\\d)(\\d{5})(?!\\d)/g);
        if (codes) return { code: codes[0], subject: m.mail_subject };
        console.log('mail without code:', (m.mail_subject || '').slice(0, 60));
      }
    } catch (e) { /* transient */ }
    await sleep(4000);
  }
  return null;
}

// ---------------------------------------------------------------------- main
(async () => {
  console.log('[1/5] browser', await launch());
  let cdp = await connect();

  // fresh signup should start at the studio root
  await cdp.send('Page.navigate', { url: 'https://studio.tripo3d.ai/' });
  await sleep(9000);
  cdp.close();
  cdp = await connect();

  const who = await openLogin(cdp);
  if (who.already) {
    console.log('[2/5] already signed in, nothing to do');
  } else {
    await clickByText(cdp, '使用邮箱登录');
    await sleep(2000);

    const box = await newMailbox();
    console.log('[2/5] mailbox', box.address);
    const sent = await submitEmail(cdp, box.address);
    console.log('[3/5] submit', JSON.stringify(sent));
    if (!sent.ok) throw new Error('could not submit address');

    const got = await pollCode(box, 150);
    if (!got) throw new Error('no verification code arrived');
    console.log('[4/5] code', got.code, '|', got.subject);

    const res = await submitCode(cdp, got.code);
    console.log('      submit code', JSON.stringify(res));
    fs.writeFileSync(STATE, JSON.stringify({ port: PORT, profile: PROFILE, mailbox: box }, null, 1));
  }

  await sleep(6000);
  const final = await cdp.expr(`(() => { ${VIS}
    const t = document.body.innerText.replace(/\\s+/g, ' ');
    const btns = [...document.querySelectorAll('button, a')].filter(vis)
      .map(b => (b.innerText || '').trim()).filter(Boolean);
    return { url: location.href,
             loggedOut: /注册\\/登录/.test(t),
             dialogs: [...document.querySelectorAll('[role=dialog], [class*=modal]')]
               .filter(vis).map(d => (d.innerText || '').replace(/\\s+/g, ' ').slice(0, 160)),
             nums: btns.filter(s => /^\\d+$/.test(s)).slice(0, 6),
             tabs: btns.slice(0, 18),
             text: t.slice(0, 400) };
  })()`);
  console.log('[5/5]', JSON.stringify(final, null, 1));
  cdp.close();
  process.exit(final.loggedOut ? 2 : 0);
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });