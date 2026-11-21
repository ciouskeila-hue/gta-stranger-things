// Generate one model on Tripo Studio and wait for it, then return its GLB URL.
//
//   node tripo_gen6.js "<prompt>" <slug> [timeoutSec]
//
// What four earlier versions got wrong, and why this one is shaped like this:
//
//  * Synthetic `input` events on the textarea (gen3) put the text in the DOM but
//    never reached Vue's model, so submitting did nothing.
//    -> Input.insertText types through the real editing pipeline instead.
//
//  * Real mouse clicks at the button's coordinates (gen4, gen5) were the right
//    idea but kept landing on a full-screen upsell scrim ("升级获得更多积分" /
//    "特别奖励") that reappears on this account, so the submit never fired.
//    -> A programmatic .click() ignores hit-testing and is therefore the one
//       reliable way to press a button that an overlay keeps covering. It is
//       safe here because the framework handler is on the button itself.
//
//  * Waiting for a fresh `.glb` in performance.getEntriesByType('resource')
//    (gen2, gen3) no longer works: the new studio streams the model into a
//    WebGL viewer without exposing a .glb resource, so the wait timed out even
//    when the job ran fine.
//    -> Completion is detected by the new model's own route appearing:
//       /zh/workspace/generate/<slug>-<uuid>. That is an <a href> the asset
//       panel renders as soon as the asset exists.
//
//  * "生成中|排队|处理中|预计" as the busy flag (gen5) matched the STATIC label
//    "预计等待更久" under the quality picker, so a stuck submit looked busy for
//    ten minutes. The busy test below only matches words that cannot appear in
//    the idle UI, and the balance is reported alongside it as a second signal.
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

/** Model routes already on the page. Each finished asset adds one. */
const MODELS = `(() => [...document.querySelectorAll('a[href*="/workspace/generate/"]')]
  .map(a => a.getAttribute('href'))
  .filter(h => /\\/workspace\\/generate\\/.+-[0-9a-f-]{20,}$/.test(h)))()`;

const DISMISS = `(() => {
  let closed = 0;
  for (const b of document.querySelectorAll('button, [role="button"], a')) {
    const t = (b.innerText || '').trim();
    if (!/^(暂不|稍后|以后再说|关闭|取消|跳过|×)$/.test(t)) continue;
    const r = b.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) { b.click(); closed++; }
  }
  for (const el of document.querySelectorAll('[aria-label*="关闭"], [aria-label*="Close"], [title*="关闭"]')) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) { el.click(); closed++; }
  }
  // Hide any surviving full-screen scrim. Narrow selector on purpose: fixed,
  // viewport-sized, a translucent black class, no text and no controls of its
  // own. display:none rather than removal, so Vue keeps a live node.
  for (const el of document.querySelectorAll('div')) {
    const st = getComputedStyle(el);
    if (st.position !== 'fixed') continue;
    const r = el.getBoundingClientRect();
    if (r.width < innerWidth * 0.9 || r.height < innerHeight * 0.9) continue;
    const cls = (el.className || '').toString();
    if (!/bg-black-?\\d|bg-black\\//.test(cls)) continue;
    if ((el.innerText || '').trim().length > 3) continue;
    if (el.querySelector('button, input, textarea')) continue;
    el.style.display = 'none';
    closed++;
  }
  return closed;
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

const FOCUS_FIELD = `(() => {
  const ta = [...document.querySelectorAll('textarea')]
    .filter(e => e.getBoundingClientRect().height > 40)
    .sort((a, b) => b.getBoundingClientRect().height - a.getBoundingClientRect().height)[0];
  if (!ta) return { ok: false };
  ta.focus();
  return { ok: true, len: ta.value.length };
})()`;

/** Press the generate button without being fooled by an overlay. */
const SUBMIT = `(() => {
  const btns = [...document.querySelectorAll('button')]
    .filter(b => /^生成\\s*\\d*$/.test((b.innerText || '').trim().replace(/\\n/g, ' ')))
    .filter(b => !b.disabled);
  if (!btns.length) {
    return { ok: false, seen: [...document.querySelectorAll('button')].map(b => (b.innerText || '').trim()).filter(Boolean).slice(0, 12) };
  }
  const b = btns[0];
  b.click();
  return { ok: true, label: (b.innerText || '').trim().replace(/\\n/g, ' ') };
})()`;

const VALUE = `(() => {
  const ta = [...document.querySelectorAll('textarea')]
    .filter(e => e.getBoundingClientRect().height > 40)[0];
  return ta ? ta.value.length : -1;
})()`;

async function pressEscape(c) {
  await c.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', windowsVirtualKeyCode: 27, code: 'Escape', key: 'Escape' });
  await c.send('Input.dispatchKeyEvent', { type: 'keyUp', windowsVirtualKeyCode: 27, code: 'Escape', key: 'Escape' });
  await sleep(300);
}

async function clearField(c) {
  await c.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', modifiers: 2, windowsVirtualKeyCode: 65, code: 'KeyA', key: 'a' });
  await c.send('Input.dispatchKeyEvent', { type: 'keyUp', modifiers: 2, windowsVirtualKeyCode: 65, code: 'KeyA', key: 'a' });
  await sleep(120);
  await c.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', windowsVirtualKeyCode: 8, code: 'Backspace', key: 'Backspace' });
  await c.send('Input.dispatchKeyEvent', { type: 'keyUp', windowsVirtualKeyCode: 8, code: 'Backspace', key: 'Backspace' });
  await sleep(250);
}

async function main() {
  const prompt = process.argv[2];
  const slug = process.argv[3] || 'model';
  const timeout = +(process.argv[4] || 900) * 1000;
  if (!prompt) throw new Error('usage: node tripo_gen6.js "<prompt>" <slug> [timeoutSec]');

  const c = await connect();
  await c.send('Emulation.setFocusEmulationEnabled', { enabled: true });

  const here = await c.eval('location.href');
  if (!String(here).includes('/workspace/generate')) {
    await c.send('Page.navigate', { url: WORKSPACE });
    await sleep(10000);
  }

  await pressEscape(c);
  const closed = await c.eval(DISMISS);
  console.log(`cleared ${closed} overlay controls`);

  let mode = await c.eval(ENSURE_TEXT_MODE);
  if (!mode.already) { await sleep(2500); mode = await c.eval(ENSURE_TEXT_MODE); }
  console.log('text mode:', JSON.stringify(mode));
  if (!mode.already && !mode.pen) throw new Error('no text-mode button');

  const before = await c.eval(MODELS);
  const bal0 = await c.eval(BAL);
  console.log(`balance before: ${bal0}, existing models: ${before.length}`);

  const field = await c.eval(FOCUS_FIELD);
  if (!field.ok) throw new Error('no composer textarea');
  if (field.len > 0) await clearField(c);
  await c.send('Input.insertText', { text: prompt });
  await sleep(500);
  const vl = await c.eval(VALUE);
  console.log(`typed ${vl} chars`);
  if (vl <= 0) throw new Error('text did not land in the field');

  await pressEscape(c);
  await c.eval(DISMISS);
  const sub = await c.eval(SUBMIT);
  console.log('submit:', JSON.stringify(sub));
  if (!sub.ok) throw new Error('cannot submit');

  const t0 = Date.now();
  const seen = new Set(before);
  let modelHref = null;
  while (Date.now() - t0 < timeout) {
    await sleep(5000);
    const st = await c.eval(`(() => ({
      models: [...document.querySelectorAll('a[href*="/workspace/generate/"]')]
        .map(a => a.getAttribute('href'))
        .filter(h => /\\/workspace\\/generate\\/.+-[0-9a-f-]{20,}$/.test(h)),
      bal: (document.body.innerText.match(/生成\\s*\\n?\\s*(\\d+)/) || [])[1] || null,
      // Words that only exist while a job is queued or running. "预计" is
      // excluded on purpose: the idle UI says "预计等待更久".
      busy: /生成中|排队中|正在生成|处理中|任务已提交/.test(document.body.innerText),
    }))()`);
    const fresh = st.models.filter((h) => !seen.has(h));
    process.stderr.write(`[${Math.round((Date.now() - t0) / 1000)}s bal=${st.bal} busy=${st.busy} new=${fresh.length}]`);
    if (fresh.length) { modelHref = fresh[fresh.length - 1]; break; }
    if (Date.now() - t0 > 120000 && !st.busy && st.bal !== null && bal0 !== null && +st.bal === bal0) {
      throw new Error('job never started: no busy indicator and the balance never moved');
    }
  }
  process.stderr.write('\n');
  if (!modelHref) throw new Error('timeout: no new model');

  const full = modelHref.startsWith('http') ? modelHref : 'https://studio.tripo3d.ai' + modelHref;
  fs.writeFileSync(path.join(OUT, slug + '.url'), full);
  const bal1 = await c.eval(BAL);
  console.log(`${slug} ready: ${full} (balance ${bal0} -> ${bal1})`);
  c.ws.close();
  process.exit(0);
}
main().catch((e) => { console.error('FAIL ' + e.message); process.exit(1); });