// Generate one model on Tripo with real input events, after clearing blockers.
//
//   node tripo_gen5.js "<prompt>" <slug> [timeoutSec]
//
// The lesson from gen4: the submit was never ignored by the app — an upsell
// modal ("升级获得更多积分") was covering the page, so every synthesized click at
// the generate button's coordinates landed on the modal overlay instead. The
// textarea had the prompt, the button was enabled, the balance never moved, and
// the only way to see it was a screenshot.
//
// So this version, before touching the composer:
//   1. disables focus emulation quirks by making the tab visible,
//   2. closes any dialog that is actually on top (Escape, then the × button,
//      then any element with aria-label containing 关闭),
//   3. verifies with elementFromPoint() that the generate button really is the
//      topmost node at its own centre — if something else is there, it reports
//      what is covering it instead of clicking blindly.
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

/** Dismiss whatever modal is on top. Returns how many things it closed. */
const DISMISS = `(() => {
  let closed = 0;
  // 0. The "特别奖励" gift dialog is dismissed by its own 暂不 button, which is
  //    the only affordance its markup exposes. Clicking it is the polite path:
  //    the app tears the modal down itself, so no node is left half-alive.
  for (const b of document.querySelectorAll('button, [role="button"], a')) {
    const t = (b.innerText || '').trim();
    if (!/^(暂不|稍后|以后再说|关闭|取消|跳过)$/.test(t)) continue;
    const r = b.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) { b.click(); closed++; }
  }
  // 1. Common close affordances by accessible name.
  const kill = [
    ...document.querySelectorAll('[aria-label*="关闭"], [aria-label*="Close"], [title*="关闭"]'),
  ];
  for (const el of kill) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) { el.click(); closed++; }
  }
  // 2. The upsell dialog is a fixed overlay; find any element whose own text
  //    starts with the upgrade headline and look for an × inside its card.
  const heads = [...document.querySelectorAll('*')].filter(
    (e) => e.children.length === 0 && /升级获得更多积分|升级解锁|订阅专享/.test(e.textContent || ''));
  for (const h of heads) {
    let box = h;
    for (let i = 0; i < 8 && box; i++) {
      box = box.parentElement;
      if (!box) break;
      const st = getComputedStyle(box);
      if (st.position === 'fixed' || st.position === 'absolute') {
        const cands = [...box.querySelectorAll('button, [role="button"], svg, div')].filter((c) => {
          const r = c.getBoundingClientRect();
          return r.width > 0 && r.width < 60 && r.height > 0 && r.height < 60 && !(c.textContent || '').trim();
        });
        for (const c of cands.slice(0, 4)) { c.click(); closed++; }
        break;
      }
    }
  }
  return closed;
})()`;

/** Last resort: neutralise any full-screen scrim that survived dismissal.
 *
 * Order matters — Escape and the close buttons are tried first because they let
 * the app tear the dialog down itself. Only a scrim that is still there after
 * that gets hidden, and only by flipping `display` on the scrim NODE, not by
 * removing it from the tree: Vue still holds a reference to it, and deleting a
 * node the framework later patches is how you get a silently dead page.
 * The selector is deliberately narrow (fixed + full-viewport + a translucent
 * background) so the app's own layout layers are never touched. */
const CLEAR_SCRIM = `(() => {
  let n = 0;
  for (const el of document.querySelectorAll('div')) {
    const st = getComputedStyle(el);
    if (st.position !== 'fixed') continue;
    const r = el.getBoundingClientRect();
    if (r.width < innerWidth * 0.9 || r.height < innerHeight * 0.9) continue;
    const cls = (el.className || '').toString();
    if (!/bg-black-?\\d|bg-black\\/|inset-0/.test(cls)) continue;
    // Only scrims: no meaningful text of their own.
    if ((el.innerText || '').trim().length > 3) continue;
    if (el.querySelector('button, input, textarea')) continue;
    el.style.display = 'none';
    n++;
  }
  return n;
})()`;

/** What is actually on top at a point? Used to refuse a blind click. */
const TOP_AT = (x, y) => `(() => {
  const el = document.elementFromPoint(${x}, ${y});
  if (!el) return { tag: null };
  const btn = el.closest('button');
  return {
    tag: el.tagName,
    cls: (el.className || '').toString().slice(0, 100),
    txt: (el.innerText || '').trim().slice(0, 40),
    inGenerateBtn: !!btn && /^生成/.test((btn.innerText || '').trim()),
    overlay: !!(el.closest('[role="dialog"]')) ||
      (getComputedStyle(el).position === 'fixed' && el.getBoundingClientRect().width > innerWidth * 0.6),
  };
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

async function clickAt(c, x, y) {
  await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none' });
  await sleep(120);
  await c.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await sleep(60);
  await c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
}

async function pressEscape(c) {
  await c.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', windowsVirtualKeyCode: 27, code: 'Escape', key: 'Escape' });
  await c.send('Input.dispatchKeyEvent', { type: 'keyUp', windowsVirtualKeyCode: 27, code: 'Escape', key: 'Escape' });
  await sleep(400);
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
  if (!prompt) throw new Error('usage: node tripo_gen5.js "<prompt>" <slug> [timeoutSec]');

  const c = await connect();
  await c.send('Emulation.setFocusEmulationEnabled', { enabled: true });

  const here = await c.eval('location.href');
  if (!String(here).includes('/workspace/generate')) {
    await c.send('Page.navigate', { url: WORKSPACE });
    await sleep(10000);
  }

  // Clear blockers first, then verify the button is genuinely reachable. Two
  // rounds, because closing the upsell reveals a second dialog on some accounts
  // (the "升级解锁导出" one).
  for (let round = 0; round < 3; round++) {
    await pressEscape(c);
    const closed = await c.eval(DISMISS);
    if (closed > 0) console.log(`dismissed ${closed} overlay controls (round ${round + 1})`);
    await sleep(600);
    const rect = await c.eval(GEN_BUTTON_RECT);
    if (rect.ok) {
      const top = await c.eval(TOP_AT(rect.x, rect.y));
      if (top.inGenerateBtn) { console.log('generate button is unobstructed'); break; }
      console.log(`blocked by ${top.tag} .${top.cls} txt="${top.txt}" overlay=${top.overlay}`);
      const cleared = await c.eval(CLEAR_SCRIM);
      if (cleared > 0) console.log(`hid ${cleared} leftover scrim(s)`);
    } else {
      console.log('generate button not found yet (round ' + (round + 1) + ')');
    }
    await sleep(800);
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
  if (!btn.ok) throw new Error('no enabled generate button');
  const top = await c.eval(TOP_AT(btn.x, btn.y));
  console.log(`button at ${btn.x},${btn.y} "${btn.label}"; topmost=${top.tag} inBtn=${top.inGenerateBtn}`);
  if (!top.inGenerateBtn) {
    throw new Error(`button is covered by ${top.tag} .${top.cls} — refusing a blind click`);
  }
  await clickAt(c, btn.x, btn.y);

  const t0 = Date.now();
  const seen = new Set(before);
  let url = null;
  while (Date.now() - t0 < timeout) {
    await sleep(5000);
    const st = await c.eval(`(() => ({
      glbs: performance.getEntriesByType('resource').map(e => e.name).filter(n => /\\.glb(\\?|$)/.test(n)),
      bal: (document.body.innerText.match(/生成\\s*\\n?\\s*(\\d+)/) || [])[1] || null,
      busy: /生成中|排队|处理中|预计/.test(document.body.innerText),
    }))()`);
    const fresh = st.glbs.filter((u) => !seen.has(u));
    process.stderr.write(`[${Math.round((Date.now() - t0) / 1000)}s bal=${st.bal} busy=${st.busy} new=${fresh.length}]`);
    if (fresh.length) { url = fresh[fresh.length - 1]; break; }
    if (Date.now() - t0 > 90000 && st.bal !== null && bal0 !== null && +st.bal === bal0 && !st.busy) {
      throw new Error('still nothing after 90 s: balance flat, no job indicator');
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