// Submit one text prompt on the CURRENT Tripo Studio workspace page and wait
// for the fresh model's GLB URL.
//
//   node tripo_gen3.js "<prompt>" <slug> [timeoutSec]
//
// What changed from tripo_gen2.js
// ------------------------------
// The studio was redesigned. The home page composer only accepts an image; the
// text box lives on /zh/workspace/generate behind a 4-way mode switch whose
// fourth button carries the i-tripo:pen icon. gen2 clicked
// `div[className*="rounded-25"]` then a pen inside it, which no longer exists,
// and it looked for the composer button by the label /生成\s*\d+/ — that still
// matches, but only AFTER the pen tab is selected, because the button renders as
// "生成\n55" where 55 is the remaining credit count.
//
// Everything else is kept from gen2 because it earned its keep: snapshot the
// resource timeline BEFORE submitting (so an older sibling model cannot satisfy
// the wait), then accept only a .glb URL that was not there before, and report
// the credit balance around the call so a silent no-op is visible.
const PORT = +(process.env.CDP_PORT || 9335);
const fs = require('fs');
const path = require('path');

const OUT = 'C:\\Users\\pc\\gta-web\\models_raw';
const WORKSPACE = 'https://studio.tripo3d.ai/zh/workspace/generate';

async function connect() {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find((t) => t.type === 'page' && /studio\.tripo3d/.test(t.url));
  if (!page) throw new Error('no studio page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const send = (m, p = {}) => new Promise((resolve, reject) => {
    const my = ++id;
    const on = (ev) => {
      const j = JSON.parse(ev.data);
      if (j.id !== my) return;
      ws.removeEventListener('message', on);
      if (j.error) reject(new Error(JSON.stringify(j.error)));
      else resolve(j.result);
    };
    ws.addEventListener('message', on);
    ws.send(JSON.stringify({ id: my, method: m, params: p }));
    setTimeout(() => reject(new Error('timeout ' + m)), 90000);
  });
  await send('Runtime.enable');
  await send('Page.enable');
  return {
    ws,
    send,
    async eval(expr) {
      const r = await send('Runtime.evaluate', {
        expression: expr, returnByValue: true, awaitPromise: true, userGesture: true,
      });
      if (r.exceptionDetails) {
        throw new Error('JS ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
      }
      return r.result.value;
    },
  };
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const BAL = `(() => {
  const t = document.body.innerText;
  const m = t.match(/生成\\s*(\\d+)/);
  return m ? +m[1] : null;
})()`;

// Make sure the text composer is on screen. Idempotent: if a textarea already
// exists this does nothing, so a retry after a failed submit does not toggle the
// mode switch back to image.
const ENSURE_TEXT_MODE = `(() => {
  const ta = [...document.querySelectorAll('textarea')]
    .find(t => t.getBoundingClientRect().height > 40);
  if (ta) return { already: true };
  const pen = [...document.querySelectorAll('button')]
    .find(b => b.querySelector('[class*="i-tripo:pen"]'));
  if (!pen) return { already: false, pen: false, url: location.href };
  pen.click();
  return { already: false, pen: true };
})()`;

const TYPE_PROMPT = (p) => `(() => {
  const ta = [...document.querySelectorAll('textarea')]
    .filter(e => e.getBoundingClientRect().height > 40)
    .sort((a, b) => b.getBoundingClientRect().height - a.getBoundingClientRect().height)[0];
  if (!ta) return { ok: false };
  const proto = Object.getPrototypeOf(ta);
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(ta, ${JSON.stringify(p)});
  ta.dispatchEvent(new Event('input', { bubbles: true }));
  ta.dispatchEvent(new Event('change', { bubbles: true }));
  return { ok: true, len: ta.value.length };
})()`;

const SUBMIT = `(() => {
  const btns = [...document.querySelectorAll('button')]
    .filter(b => /^生成\\s*\\d*$/.test((b.innerText || '').trim().replace(/\\n/g, ' ')));
  const btn = btns.find(b => !b.disabled);
  if (!btn) {
    return { ok: false, seen: [...document.querySelectorAll('button')].map(b => (b.innerText || '').trim()).filter(Boolean).slice(0, 15) };
  }
  btn.click();
  return { ok: true, label: btn.innerText.trim().replace(/\\n/g, ' ') };
})()`;

async function main() {
  const prompt = process.argv[2];
  const slug = process.argv[3] || 'model';
  const timeout = +(process.argv[4] || 900) * 1000;
  if (!prompt) throw new Error('usage: node tripo_gen3.js "<prompt>" <slug> [timeoutSec]');

  const c = await connect();

  // The page may be on the home gallery; the text composer lives on the
  // workspace route, so navigate there unless we are already on it.
  const here = await c.eval('location.href');
  if (!/\/workspace\/generate/.test(String(here))) {
    await c.send('Page.navigate', { url: WORKSPACE });
    await sleep(9000);
  }

  let mode = await c.eval(ENSURE_TEXT_MODE);
  if (!mode.already) {
    await sleep(2500);
    mode = await c.eval(ENSURE_TEXT_MODE);
  }
  console.log('text mode:', JSON.stringify(mode));
  if (!mode.already && !mode.pen) throw new Error('no text-mode button on ' + mode.url);

  const before = await c.eval(`(() => performance.getEntriesByType('resource')
    .map(e => e.name).filter(n => /\\.glb(\\?|$)/.test(n)))()`);
  const bal0 = await c.eval(BAL);
  console.log(`balance before: ${bal0}, existing glbs: ${before.length}`);

  const typed = await c.eval(TYPE_PROMPT(prompt));
  if (!typed.ok) throw new Error('no composer textarea');
  await sleep(900);

  const sub = await c.eval(SUBMIT);
  console.log('submit:', JSON.stringify(sub));
  if (!sub.ok) throw new Error('cannot submit');

  const t0 = Date.now();
  const seen = new Set(before);
  let url = null;
  while (Date.now() - t0 < timeout) {
    await sleep(5000);
    const st = await c.eval(`(() => ({
      glbs: performance.getEntriesByType('resource').map(e => e.name).filter(n => /\\.glb(\\?|$)/.test(n)),
      bal: (document.body.innerText.match(/生成\\s*(\\d+)/) || [])[1] || null,
    }))()`);
    const fresh = st.glbs.filter((u) => !seen.has(u));
    process.stderr.write(`[${Math.round((Date.now() - t0) / 1000)}s bal=${st.bal} new=${fresh.length}]`);
    if (fresh.length) { url = fresh[fresh.length - 1]; break; }
  }
  process.stderr.write('\n');
  if (!url) throw new Error('timeout: no new model');

  fs.writeFileSync(path.join(OUT, slug + '.url'), url);
  const bal1 = await c.eval(BAL);
  console.log(`${slug} ready (balance ${bal0} -> ${bal1})`);
  c.ws.close();
  process.exit(0);
}
main().catch((e) => { console.error('FAIL ' + e.message); process.exit(1); });