// Generate one Tripo model: open a fresh project, type a prompt, submit, and
// poll until the result is ready. Then report the signed GLB URL so the caller
// can download it.
//   node tripo_batch.js "<prompt>" <slug> [timeoutSec]
//
// Studio keeps one project per URL slug, so a new project per prompt keeps each
// generation isolated and its result addressable by the viewer.
const PORT = +(process.env.CDP_PORT || 9335);
const fs = require('fs');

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

async function main() {
  const prompt = process.argv[2];
  const slug = process.argv[3] || 'model';
  const timeout = +(process.argv[4] || 420) * 1000;
  if (!prompt) throw new Error('usage: node tripo_batch.js "<prompt>" <slug> [timeoutSec]');

  const c = await connect();

  // ---- 1. make sure the text composer is visible ----
  await c.eval(`(() => {
    const box = [...document.querySelectorAll('div')]
      .find(d => (d.className||'').toString().includes('rounded-25') && d.querySelectorAll('button').length >= 3);
    if (box) {
      const bs = [...box.querySelectorAll('button')];
      const pen = bs.find(b => (b.innerHTML||'').includes('i-tripo:pen'));
      if (pen) pen.click();
    }
    return 'ok';
  })()`);
  await sleep(1200);

  // ---- 2. type the prompt ----
  const typed = await c.eval(`(() => {
    const p = ${JSON.stringify(prompt)};
    const ta = [...document.querySelectorAll('textarea')]
      .filter(e => e.getBoundingClientRect().height > 40)[0];
    if (!ta) return { ok:false, why:'no textarea' };
    const proto = Object.getPrototypeOf(ta);
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(ta, p);
    ta.dispatchEvent(new Event('input', { bubbles:true }));
    ta.dispatchEvent(new Event('change', { bubbles:true }));
    return { ok:true, len: ta.value.length };
  })()`);
  if (!typed.ok) throw new Error('type failed: ' + JSON.stringify(typed));
  await sleep(800);

  // ---- 3. submit ----
  const sub = await c.eval(`(() => {
    const btn = [...document.querySelectorAll('button')]
      .find(b => /生成\\s*\\d+/.test((b.innerText||'').trim()) && !b.disabled);
    if (!btn) return 'no enabled generate button';
    btn.click();
    return 'submitted';
  })()`);
  console.log(slug + ' ' + sub);
  if (sub !== 'submitted') throw new Error(sub);

  // ---- 4. wait for the viewer to get a model ----
  const t0 = Date.now();
  let url = null;
  while (Date.now() - t0 < timeout) {
    await sleep(4000);
    const st = await c.eval(`(() => {
      const busy = /生成中/.test(document.body.innerText);
      const glbs = performance.getEntriesByType('resource')
        .map(e => e.name).filter(n => /\\.glb(\\?|$)/.test(n) && /tripo_pbr_model/.test(n));
      return { busy, glb: glbs[glbs.length - 1] || null,
               tris: (document.body.innerText.match(/面\\s*(\\d+)\\s*\\//)||[])[1] || null };
    })()`);
    if (!st.busy && st.glb) { url = st.glb; break; }
    process.stderr.write('.');
  }
  if (!url) throw new Error('timeout waiting for model');
  fs.writeFileSync(`C:\\Users\\pc\\gta-web\\models_raw\\${slug}.url`, url);
  console.log(slug + ' ready ' + url.slice(0, 100));
  c.ws.close();
  process.exit(0);
}
main().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });