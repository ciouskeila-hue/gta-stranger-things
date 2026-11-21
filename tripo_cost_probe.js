// Why did the submit 403? Because the wallet is empty. Find what a generation
// actually costs and what the cheapest valid option is.
//
// The server said {"code":2010,"message":"Insufficient credits"} while the
// payment endpoint reported wallet.total_credit = 15. So either the composer is
// configured above 15 credits, or nothing can be generated at all. Dump the
// composer's own cost text and the quality picker's options so we can pick a
// setting that fits.
const PORT = +(process.env.CDP_PORT || 9335);

(async () => {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find((t) => t.type === 'page' && /studio\.tripo3d/.test(t.url));
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const pending = new Map();
  ws.addEventListener('message', (e) => {
    const j = JSON.parse(e.data);
    if (j.id && pending.has(j.id)) {
      const { resolve, reject } = pending.get(j.id);
      pending.delete(j.id);
      if (j.error) reject(new Error(JSON.stringify(j.error)));
      else resolve(j.result);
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

  await send('Runtime.enable');
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });

  const out = await ev(`(() => {
    const res = {};
    // everything on screen that mentions a price
    res.moneyText = (document.body.innerText.match(/[^\\n]{0,40}(积分|消耗|credit|费用|扣)[^\\n]{0,40}/gi) || []).slice(0, 25);
    // quality picker: chips / option rows near the composer
    const chips = [...document.querySelectorAll('button,div[role=tab],[role=menuitem]')]
      .filter(e => /标准|精细|默认|高清|快速|质感|几何/i.test((e.innerText || '').trim()) && (e.innerText || '').trim().length < 20)
      .map(e => ({ t: (e.innerText || '').trim().replace(/\\n/g, ' '), cls: (e.className||'').toString().slice(0,80),
                   sel: /c-black|active|selected|c-white\\b/.test((e.className||'').toString()) }));
    res.quality = chips.slice(0, 20);
    // the composer box text, for context
    const ta = [...document.querySelectorAll('textarea')].filter(t => t.getBoundingClientRect().height > 40)[0];
    const box = ta ? ta.closest('div[class*="rounded"]') : null;
    res.composerText = box ? (box.innerText || '').replace(/\\n+/g, ' | ').slice(0, 400) : null;
    // radio/select controls anywhere in the composer's form
    res.selects = [...document.querySelectorAll('select')].map(s => ({ name: s.name, val: s.value,
      opts: [...s.options].map(o => o.textContent.trim()) }));
    res.checks = [...document.querySelectorAll('input[type=checkbox]')].map(c => ({ name: c.name, checked: c.checked }));
    return res;
  })()`);
  console.log(JSON.stringify(out, null, 1));
  ws.close();
})().catch((e) => { console.error('FAIL ' + e.message); process.exit(1); });