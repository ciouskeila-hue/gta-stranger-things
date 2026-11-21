// Drive the DeepSeek chat tab through CDP.
//   node ds.js send "<text>"          — type into the composer and submit
//   node ds.js sendfile <path> "<text>" — attach a file, then send
//   node ds.js last [n]               — print the last assistant reply
//   node ds.js wait [seconds]         — wait until generation stops
//   node ds.js state                  — {busy, lastLen, lastText tail}
const PORT = 9222;

async function page() {
  const r = await fetch(`http://127.0.0.1:${PORT}/json/list`);
  const ts = await r.json();
  return ts.find(t => t.type === 'page' && /deepseek/.test(t.url));
}

function conn(url) {
  const api = { id: 0, pending: new Map() };
  return new Promise((res, rej) => {
    const ws = new WebSocket(url);
    ws.onopen = () => res({
      ws,
      send(method, params = {}) {
        const id = ++api.id;
        return new Promise((resolve, reject) => {
          api.pending.set(id, { resolve, reject });
          ws.send(JSON.stringify({ id, method, params }));
          setTimeout(() => {
            if (api.pending.has(id)) { api.pending.delete(id); reject(new Error('timeout ' + method)); }
          }, 120000);
        });
      },
      async eval(expr) {
        const r2 = await this.send('Runtime.evaluate', {
          expression: expr, returnByValue: true, awaitPromise: true, userGesture: true,
        });
        if (r2.exceptionDetails) throw new Error('JS: ' +
          (r2.exceptionDetails.exception?.description || r2.exceptionDetails.text));
        return r2.result.value;
      },
      close() { try { ws.close(); } catch {} },
    });
    ws.onerror = e => rej(new Error('ws: ' + (e.message || e.type)));
    ws.onmessage = ev => {
      const m = JSON.parse(ev.data);
      if (m.id && api.pending.has(m.id)) {
        const { resolve, reject } = api.pending.get(m.id);
        api.pending.delete(m.id);
        m.error ? reject(new Error(JSON.stringify(m.error))) : resolve(m.result);
      }
    };
  });
}

const HELPERS = `
  const TA = () => document.querySelector('textarea');
  const sleep = ms => new Promise(r => setTimeout(r, ms));
`;

// React ignores a plain .value assignment; go through the native setter so the
// composer's onChange actually fires and the send button enables.
const SET_TEXT = `
  (function(txt){
    const ta = document.querySelector('textarea');
    if (!ta) return 'NO_TEXTAREA';
    const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
    set.call(ta, txt);
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    ta.dispatchEvent(new Event('change', { bubbles: true }));
    ta.focus();
    return ta.value.length;
  })(TEXTGOESHERE)
`;

const CLICK_SEND = `
  (function(){
    const ta = document.querySelector('textarea');
    if (!ta) return 'NO_TEXTAREA';
    // The submit control is the primary-styled button in the composer toolbar.
    const scope = ta.closest('form') || ta.parentElement.parentElement.parentElement;
    const btn = scope.querySelector('.ds-button--primary');
    if (!btn) return 'NO_SEND_BUTTON';
    if (btn.className.includes('disabled') || btn.getAttribute('aria-disabled') === 'true') {
      return 'SEND_DISABLED';
    }
    btn.click();
    return 'clicked';
  })()
`;

async function send(c, text) {
  const setRes = await c.eval(SET_TEXT.replace('TEXTGOESHERE', JSON.stringify(text)));
  if (setRes === 'NO_TEXTAREA') throw new Error('composer textarea not found');
  await new Promise(r => setTimeout(r, 350));
  let r = await c.eval(CLICK_SEND);
  if (r === 'NO_SEND_BUTTON') {
    // fallback: Enter
    r = await c.eval(`(function(){const ta=document.querySelector('textarea');
      ta.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',code:'Enter',keyCode:13,which:13,bubbles:true}));
      return 'enter';})()`);
  }
  return r;
}

const STATE = `
  (function(){
    const ta = document.querySelector('textarea');
    const busy = !!document.querySelector('[class*=stop], [aria-label*=stop], [aria-label*=停止]');
    const nodes = [...document.querySelectorAll('[class*=ds-markdown]')];
    const last = nodes.length ? nodes[nodes.length-1].innerText : '';
    return { busy, blocks: nodes.length, lastLen: last.length, tail: last.slice(-400), val: ta ? ta.value.length : -1 };
  })()
`;

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  const t = await page();
  if (!t) throw new Error('no deepseek page');
  const c = await conn(t.webSocketDebuggerUrl);
  await c.send('Runtime.enable');
  try {
    if (cmd === 'send') {
      console.log('send ->', await send(c, rest.join(' ')));
    } else if (cmd === 'state') {
      const s = await c.eval(STATE);
      console.log(JSON.stringify(s, null, 2));
    } else if (cmd === 'last') {
      const n = parseInt(rest[0] || '4000', 10);
      const txt = await c.eval(`
        (function(){const ns=[...document.querySelectorAll('[class*=ds-markdown]')];
         return ns.length? ns[ns.length-1].innerText : 'NONE';})()`);
      console.log(txt.length > n ? txt.slice(-n) : txt);
    } else if (cmd === 'wait') {
      const limit = parseInt(rest[0] || '180', 10);
      const t0 = Date.now();
      let quiet = 0, prev = -1;
      while ((Date.now() - t0) / 1000 < limit) {
        const s = await c.eval(STATE);
        if (!s.busy && s.lastLen === prev) { if (++quiet >= 3) break; }
        else quiet = 0;
        prev = s.lastLen;
        await new Promise(r => setTimeout(r, 2000));
      }
      const s = await c.eval(STATE);
      console.log(JSON.stringify({ busy: s.busy, lastLen: s.lastLen,
        elapsed: Math.round((Date.now() - t0) / 1000) }));
    } else if (cmd === 'all') {
      const txt = await c.eval(`
        (function(){const ns=[...document.querySelectorAll('[class*=ds-markdown]')];
         return ns.map((n,i)=>'===['+i+']===\\n'+n.innerText).join('\\n');})()`);
      console.log(txt);
    } else {
      console.error('usage: ds.js send <text> | state | last [n] | wait [sec] | all');
      process.exitCode = 2;
    }
  } finally { c.close(); }
}
main().then(() => process.exit(0),
            e => { console.error('FAIL: ' + e.message); process.exit(1); });