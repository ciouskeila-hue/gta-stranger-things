// The one that has to work: clear blockers, type, real-click, confirm the POST.
//
// Everything before this script learned one thing each:
//   - .click() on the button is ignored (pointer-events:none on the whole page,
//     set by an open Radix dialog, so the browser routes the click elsewhere);
//   - the dialog cannot be dismissed from JS because its handler also ignores
//     synthetic events — only a real mouse event closes it;
//   - once it IS closed the page returns to pointer-events:auto.
//
// So this script does the full sequence in one pass and proves the submit by
// watching for POST /v2/studio/message/new — the request the app makes when a
// generation is actually accepted. The credit drop follows; the balance alone is
// too slow to be the first signal.
const PORT = +(process.env.CDP_PORT || 9335);
const fs = require('fs');
const path = require('path');

const OUT = 'C:\\Users\\pc\\gta-web\\models_raw';
const WORKSPACE = 'https://studio.tripo3d.ai/zh/workspace/generate';

(async () => {
  const prompt = process.argv[2];
  const slug = process.argv[3] || 'model';
  const timeout = +(process.argv[4] || 1200) * 1000;
  if (!prompt) throw new Error('usage: node tripo_run.js "<prompt>" <slug> [timeoutSec]');

  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find((t) => t.type === 'page' && /studio\.tripo3d/.test(t.url));
  if (!page) throw new Error('no studio page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });

  let id = 0;
  const pending = new Map();
  const netReqs = [];
  ws.addEventListener('message', (e) => {
    const j = JSON.parse(e.data);
    if (j.id && pending.has(j.id)) {
      const { resolve, reject } = pending.get(j.id);
      pending.delete(j.id);
      if (j.error) reject(new Error(JSON.stringify(j.error)));
      else resolve(j.result);
      return;
    }
    if (j.method === 'Network.requestWillBeSent') {
      const u = j.params.request.url;
      if (/tripo3d\.ai\/v2\//.test(u)) {
        netReqs.push({ url: u, method: j.params.request.method,
                       post: (j.params.request.postData || '').slice(0, 500) });
      }
    }
  });
  const send = (m, p = {}) => new Promise((resolve, reject) => {
    const my = ++id;
    pending.set(my, { resolve, reject });
    ws.send(JSON.stringify({ id: my, method: m, params: p }));
    setTimeout(() => { if (pending.delete(my)) reject(new Error('timeout ' + m)); }, 60000);
  });
  const ev = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error('JS ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
    return r.result.value;
  };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  async function clickAt(x, y) {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none' });
    await sleep(120);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await sleep(70);
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  }

  await send('Runtime.enable');
  await send('Page.enable');
  await send('Network.enable');
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });

  /**
   * Close every open modal by clicking its own × with a real mouse event, and
   * verify the document is interactive again afterwards. `bodyPE` is the test:
   * Radix sets pointer-events:none on <body> while a dialog is open, so it flips
   * back to auto exactly when the last one closes.
   */
  async function unblock() {
    for (let attempt = 0; attempt < 6; attempt++) {
      const pe = await ev(`getComputedStyle(document.body).pointerEvents`);
      if (pe !== 'none') return true;
      const layers = await ev(`(() => {
        const out = [];
        for (const el of document.querySelectorAll('div')) {
          const st = getComputedStyle(el);
          if (st.position !== 'fixed' || st.display === 'none' || st.visibility === 'hidden') continue;
          const r = el.getBoundingClientRect();
          if (r.width < 200 || r.height < 200) continue;
          const close = [...el.querySelectorAll('button')].find(b => b.querySelector('[class*="i-tripo:close"]'));
          if (!close) continue;
          const cr = close.getBoundingClientRect();
          out.push({ x: Math.round(cr.x + cr.width / 2), y: Math.round(cr.y + cr.height / 2),
                     z: +st.zIndex || 0 });
        }
        return out;
      })()`);
      if (!layers.length) {
        console.log('no close control in any fixed layer; giving up on this attempt');
        return false;
      }
      layers.sort((a, b) => b.z - a.z);
      console.log(`closing modal at ${layers[0].x},${layers[0].y} (z=${layers[0].z})`);
      await clickAt(layers[0].x, layers[0].y);
      await sleep(1500);
    }
    return (await ev(`getComputedStyle(document.body).pointerEvents`)) !== 'none';
  }

  const here = await ev('location.href');
  if (!String(here).includes('/workspace/generate')) {
    await send('Page.navigate', { url: WORKSPACE });
    await sleep(10000);
  }
  for (let i = 0; i < 4; i++) {
    await unblock();
    const pe = await ev(`(() => {
      const b = [...document.querySelectorAll('button')].find(x => /^生成\\s*\\d*$/.test((x.innerText || '').trim().replace(/\\n/g, ' ')));
      return b ? getComputedStyle(b).pointerEvents : 'no-button';
    })()`);
    if (pe === 'auto') break;
  }
  console.log('button pointer-events:', await ev(`(() => {
    const b = [...document.querySelectorAll('button')].find(x => /^生成\\s*\\d*$/.test((x.innerText || '').trim().replace(/\\n/g, ' ')));
    return b ? getComputedStyle(b).pointerEvents : 'none';
  })()`));

  // Text mode (4th tab, the pen). Idempotent.
  const mode = await ev(`(() => {
    const ta = [...document.querySelectorAll('textarea')].find(t => t.getBoundingClientRect().height > 40);
    if (ta) return 'already';
    const pen = [...document.querySelectorAll('button')].find(b => b.querySelector('[class*="i-tripo:pen"]'));
    if (!pen) return 'missing';
    pen.click();
    return 'clicked';
  })()`);
  if (mode === 'missing') throw new Error('no text-mode tab');
  await sleep(1200);

  const before = await ev(`(() => [...document.querySelectorAll('a[href*="/workspace/generate/"]')]
    .map(a => a.getAttribute('href'))
    .filter(h => /\\/workspace\\/generate\\/.+-[0-9a-f-]{20,}$/.test(h)))()`);
  const bal0 = await ev(`(() => { const m = document.body.innerText.match(/生成\\s*\\n?\\s*(\\d+)/); return m ? +m[1] : null; })()`);
  console.log(`balance ${bal0}, existing models ${before.length}`);

  const field = await ev(`(() => {
    const ta = [...document.querySelectorAll('textarea')].filter(t => t.getBoundingClientRect().height > 40)[0];
    if (!ta) return { ok: false };
    ta.focus();
    return { ok: true, len: ta.value.length };
  })()`);
  if (!field.ok) throw new Error('no composer');
  if (field.len > 0) {
    await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', modifiers: 2, windowsVirtualKeyCode: 65, code: 'KeyA', key: 'a' });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', modifiers: 2, windowsVirtualKeyCode: 65, code: 'KeyA', key: 'a' });
    await sleep(120);
    await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', windowsVirtualKeyCode: 8, code: 'Backspace', key: 'Backspace' });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', windowsVirtualKeyCode: 8, code: 'Backspace', key: 'Backspace' });
    await sleep(250);
  }
  await send('Input.insertText', { text: prompt });
  await sleep(600);
  const vl = await ev(`(() => { const t = [...document.querySelectorAll('textarea')].filter(t => t.getBoundingClientRect().height > 40)[0]; return t ? t.value.length : -1; })()`);
  console.log(`typed ${vl} chars`);
  if (vl <= 0) throw new Error('prompt did not reach the field');

  // The click must land right now: any modal that opens on focus would re-inert
  // the page, so re-check immediately before pressing.
  await unblock();

  const btn = await ev(`(() => {
    const b = [...document.querySelectorAll('button')].find(x => /^生成\\s*\\d*$/.test((x.innerText || '').trim().replace(/\\n/g, ' ')));
    if (!b) return { ok: false };
    const r = b.getBoundingClientRect();
    return { ok: true, x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2),
             pe: getComputedStyle(b).pointerEvents };
  })()`);
  console.log('button:', JSON.stringify(btn));
  if (!btn.ok) throw new Error('no generate button');
  if (btn.pe !== 'auto') throw new Error('page is still inert (pointer-events=' + btn.pe + ')');

  netReqs.length = 0;
  await clickAt(btn.x, btn.y);
  console.log('clicked generate');

  // A generation is accepted when the app POSTs to message/new. That request is
  // the proof; the balance only updates when the job finishes.
  let started = false;
  const t0 = Date.now();
  while (Date.now() - t0 < 45000) {
    await sleep(1500);
    if (netReqs.some((r) => /message\/new/.test(r.url))) { started = true; break; }
  }
  console.log('submit registered:', started, JSON.stringify(netReqs.slice(0, 3)));
  if (!started) {
    const texts = await ev(`document.body.innerText.slice(0, 260).replace(/\\n+/g, ' | ')`);
    throw new Error('no message/new request after the click. Page says: ' + texts);
  }

  // Wait for the finished asset: the studio adds a route per model.
  const seen = new Set(before);
  let href = null;
  while (Date.now() - t0 < timeout) {
    await sleep(6000);
    const models = await ev(`(() => [...document.querySelectorAll('a[href*="/workspace/generate/"]')]
      .map(a => a.getAttribute('href'))
      .filter(h => /\\/workspace\\/generate\\/.+-[0-9a-f-]{20,}$/.test(h)))()`);
    const fresh = models.filter((h) => !seen.has(h));
    const bal = await ev(`(() => { const m = document.body.innerText.match(/生成\\s*\\n?\\s*(\\d+)/); return m ? +m[1] : null; })()`);
    process.stderr.write(`[${Math.round((Date.now() - t0) / 1000)}s bal=${bal} new=${fresh.length}]`);
    if (fresh.length) { href = fresh[fresh.length - 1]; break; }
  }
  process.stderr.write('\n');
  if (!href) throw new Error('timeout waiting for the finished model');

  const full = href.startsWith('http') ? href : 'https://studio.tripo3d.ai' + href;
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, slug + '.url'), full);
  console.log(`${slug}: ${full}`);
  ws.close();
  process.exit(0);
})().catch((e) => { console.error('FAIL ' + e.message); process.exit(1); });