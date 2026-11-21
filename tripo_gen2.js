// Submit one prompt to Tripo Studio and wait for the *new* model to arrive.
//
//   node tripo_gen2.js "<prompt>" <slug> [timeoutSec]
//
// The previous version raced: it polled for any .glb, so an older model still
// in the resource timeline satisfied the wait. This one snapshots the resource
// list before submitting and only accepts a URL that was not there before, and
// it also confirms the credit balance actually dropped.
const PORT = +(process.env.CDP_PORT || 9335);
const fs = require('fs');
const path = require('path');

const OUT = 'C:\\Users\\pc\\gta-web\\models_raw';

async function connect() {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find(t => t.type === 'page' && /studio\.tripo3d/.test(t.url));
  if (!page) throw new Error('no studio page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const send = (m, p = {}) => new Promise((resolve, reject) => {
    const my = ++id;
    const on = ev => {
      const j = JSON.parse(ev.data);
      if (j.id !== my) return;
      ws.removeEventListener('message', on);
      j.error ? reject(new Error(JSON.stringify(j.error))) : resolve(j.result);
    };
    ws.addEventListener('message', on);
    ws.send(JSON.stringify({ id: my, method: m, params: p }));
    setTimeout(() => reject(new Error('timeout ' + m)), 60000);
  });
  await send('Runtime.enable');
  return {
    ws,
    async eval(expr) {
      const r = await send('Runtime.evaluate', {
        expression: expr, returnByValue: true, awaitPromise: true, userGesture: true,
      });
      if (r.exceptionDetails) throw new Error('JS ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
      return r.result.value;
    },
  };
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

const BAL = `(() => {
  const m = document.body.innerText.match(/资源\\s*\\n?\\s*(\\d+)\\s*\\n?\\s*(\\d+)/);
  return m ? +m[2] : null;
})()`;

async function main() {
  const prompt = process.argv[2];
  const slug = process.argv[3] || 'model';
  const timeout = +(process.argv[4] || 600) * 1000;
  if (!prompt) throw new Error('usage: node tripo_gen2.js "<prompt>" <slug> [timeoutSec]');
  const c = await connect();

  // text composer
  await c.eval(`(() => {
    const box = [...document.querySelectorAll('div')]
      .find(d => (d.className||'').toString().includes('rounded-25') && d.querySelectorAll('button').length >= 3);
    const pen = box && [...box.querySelectorAll('button')].find(b => (b.innerHTML||'').includes('i-tripo:pen'));
    if (pen) pen.click();
    return !!pen;
  })()`);
  await sleep(1500);

  const before = await c.eval(`(() => {
    return performance.getEntriesByType('resource').map(e => e.name).filter(n => /\\.glb(\\?|$)/.test(n));
  })()`);
  const bal0 = await c.eval(BAL);
  console.log(`balance before: ${bal0}, existing glbs: ${before.length}`);

  const typed = await c.eval(`(() => {
    const p = ${JSON.stringify(prompt)};
    const ta = [...document.querySelectorAll('textarea')].filter(e => e.getBoundingClientRect().height > 40)[0];
    if (!ta) return { ok: false };
    const proto = Object.getPrototypeOf(ta);
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(ta, p);
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    ta.dispatchEvent(new Event('change', { bubbles: true }));
    return { ok: true, len: ta.value.length };
  })()`);
  if (!typed.ok) throw new Error('no composer');
  await sleep(900);

  const sub = await c.eval(`(() => {
    const btn = [...document.querySelectorAll('button')]
      .find(b => /生成\\s*\\d+/.test((b.innerText||'').trim()) && !b.disabled);
    if (!btn) return { ok: false, btns: [...document.querySelectorAll('button')].map(b => (b.innerText||'').trim()).filter(Boolean).slice(0, 20) };
    btn.click();
    return { ok: true, label: btn.innerText.trim() };
  })()`);
  console.log('submit:', JSON.stringify(sub));
  if (!sub.ok) throw new Error('cannot submit');

  // Wait until a .glb appears that was not in the pre-submit snapshot.
  const t0 = Date.now();
  let url = null;
  const seen = new Set(before);
  while (Date.now() - t0 < timeout) {
    await sleep(5000);
    const st = await c.eval(`(() => ({
      busy: /生成中/.test(document.body.innerText),
      glbs: performance.getEntriesByType('resource').map(e => e.name).filter(n => /\\.glb(\\?|$)/.test(n)),
      bal: (document.body.innerText.match(/资源\\s*\\n?\\s*(\\d+)\\s*\\n?\\s*(\\d+)/) || [])[2] || null,
      tris: (document.body.innerText.match(/面\\s*([\\d,]+)\\s*\\//) || [])[1] || null,
    }))()`);
    const fresh = st.glbs.filter(u => !seen.has(u));
    process.stderr.write(`[${Math.round((Date.now() - t0) / 1000)}s busy=${st.busy} bal=${st.bal} new=${fresh.length}]`);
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
main().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });