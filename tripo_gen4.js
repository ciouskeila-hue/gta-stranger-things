// Generate one model on Tripo with TRUSTED input events.
//
//   node tripo_gen4.js "<prompt>" <slug> [timeoutSec]
//
// Why gen3 failed
// ---------------
// gen3 set the textarea's value through the native value setter and fired a
// synthetic `input` event, then called .click() on the generate button. The
// characters landed in the DOM (the textarea really contained the prompt) but
// the app never acted: the balance stayed at 55 and no request went out. Vue 3's
// v-model reads the component's own state, and a synthetic click on a
// framework-managed button is ignored by handlers that check event.isTrusted.
//
// So this version drives the page the way a person does: focus the field, type
// with Input.insertText, and click the button by its real screen coordinates
// with Input.dispatchMouseEvent. It also watches the balance, which is the only
// signal that proves the job was actually queued (a stuck submit leaves it flat).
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
        expression: expr, returnByValue: true, awaitPromise: true,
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
  const m = document.body.innerText.match(/生成\\s*\\n?\\s*(\\d+)/);
  return m ? +m[1] : null;
})()`;

const ENSURE_TEXT_MODE = `(() => {
  const ta = [...document.querySelectorAll('textarea')]
    .find(t => t.getBoundingClientRect().height > 40);
  if (ta) return { already: true };
  const pen = [...document.querySelectorAll('button')]
    .find(b => b.querySelector('[class*="i-tripo:pen"]'));
  if (!pen) return { already: false, pen: false };
  pen.click();
  return { already: false, pen: true };
})()`;

// Focus the composer and clear it the way a user would: select-all then delete
// is not available, so use the app's own model update plus a real keystroke to
// make sure the framework sees a change.
const FOCUS_FIELD = `(() => {
  const ta = [...document.querySelectorAll('textarea')]
    .filter(e => e.getBoundingClientRect().height > 40)
    .sort((a, b) => b.getBoundingClientRect().height - a.getBoundingClientRect().height)[0];
  if (!ta) return { ok: false };
  ta.focus();
  const r = ta.getBoundingClientRect();
  return { ok: true, x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2), len: ta.value.length };
})()`;

const GEN_BUTTON_RECT = `(() => {
  const btns = [...document.querySelectorAll('button')]
    .filter(b => /^生成\\s*\\d*$/.test((b.innerText || '').trim().replace(/\\n/g, ' ')))
    .filter(b => !b.disabled);
  if (!btns.length) return { ok: false };
  const b = btns[0];
  const r = b.getBoundingClientRect();
  return { ok: true, x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2),
           label: (b.innerText || '').trim().replace(/\\n/g, ' ') };
})()`;

const VALUE = `(() => {
  const ta = [...document.querySelectorAll('textarea')]
    .filter(e => e.getBoundingClientRect().height > 40)[0];
  return ta ? ta.value.length : -1;
})()`;

/** Click a point with a real mouse event, complete press+release. */
async function clickAt(c, x, y) {
  await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none' });
  await sleep(120);
  await c.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await sleep(60);
  await c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
}

async function clearField(c) {
  // Ctrl+A then Backspace, dispatched as real key events to the focused field.
  await c.send('Input.dispatchKeyEvent', {
    type: 'rawKeyDown', modifiers: 2, windowsVirtualKeyCode: 65, code: 'KeyA', key: 'a',
  });
  await c.send('Input.dispatchKeyEvent', {
    type: 'keyUp', modifiers: 2, windowsVirtualKeyCode: 65, code: 'KeyA', key: 'a',
  });
  await sleep(120);
  await c.send('Input.dispatchKeyEvent', {
    type: 'rawKeyDown', windowsVirtualKeyCode: 8, code: 'Backspace', key: 'Backspace',
  });
  await c.send('Input.dispatchKeyEvent', {
    type: 'keyUp', windowsVirtualKeyCode: 8, code: 'Backspace', key: 'Backspace',
  });
  await sleep(200);
}

async function main() {
  const prompt = process.argv[2];
  const slug = process.argv[3] || 'model';
  const timeout = +(process.argv[4] || 900) * 1000;
  if (!prompt) throw new Error('usage: node tripo_gen4.js "<prompt>" <slug> [timeoutSec]');

  const c = await connect();

  const here = await c.eval('location.href');
  if (!String(here).includes('/workspace/generate')) {
    await c.send('Page.navigate', { url: WORKSPACE });
    await sleep(10000);
  }

  let mode = await c.eval(ENSURE_TEXT_MODE);
  if (!mode.already) {
    await sleep(2500);
    mode = await c.eval(ENSURE_TEXT_MODE);
  }
  console.log('text mode:', JSON.stringify(mode));
  if (!mode.already && !mode.pen) throw new Error('no text-mode button');

  const before = await c.eval(`(() => performance.getEntriesByType('resource')
    .map(e => e.name).filter(n => /\\.glb(\\?|$)/.test(n)))()`);
  const bal0 = await c.eval(BAL);
  console.log(`balance before: ${bal0}, existing glbs: ${before.length}`);

  const field = await c.eval(FOCUS_FIELD);
  if (!field.ok) throw new Error('no composer textarea');
  if (field.len > 0) await clearField(c);
  await c.send('Input.insertText', { text: prompt });
  await sleep(400);
  const vl = await c.eval(VALUE);
  console.log(`typed ${vl} chars`);
  if (vl <= 0) throw new Error('text did not land in the field');

  const btn = await c.eval(GEN_BUTTON_RECT);
  console.log('generate button:', JSON.stringify(btn));
  if (!btn.ok) throw new Error('no enabled generate button');
  await clickAt(c, btn.x, btn.y);

  const t0 = Date.now();
  const seen = new Set(before);
  let url = null;
  let queued = false;
  while (Date.now() - t0 < timeout) {
    await sleep(5000);
    const st = await c.eval(`(() => ({
      glbs: performance.getEntriesByType('resource').map(e => e.name).filter(n => /\\.glb(\\?|$)/.test(n)),
      bal: (document.body.innerText.match(/生成\\s*\\n?\\s*(\\d+)/) || [])[1] || null,
      busy: /生成中|排队|处理中/.test(document.body.innerText),
    }))()`);
    const fresh = st.glbs.filter((u) => !seen.has(u));
    if (st.bal !== null && bal0 !== null && +st.bal < bal0) queued = true;
    if (st.busy) queued = true;
    process.stderr.write(`[${Math.round((Date.now() - t0) / 1000)}s bal=${st.bal} busy=${st.busy} new=${fresh.length}]`);
    if (fresh.length) { url = fresh[fresh.length - 1]; break; }
    // Give up early if ten polls pass with no sign the job was accepted at all.
    if (!queued && Date.now() - t0 > 60000) {
      throw new Error('submit was ignored: balance unchanged and no job indicator');
    }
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