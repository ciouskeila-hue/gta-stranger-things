// Why does the generate button do nothing? Inspect the composer's state.
//
// The click reaches the button, no request is made, no console error appears.
// That points at an internal validation gate: the form decides the text is not
// a valid prompt (empty model state, wrong tab selected, stale mode) and returns
// without calling the API. This probe reads that state instead of guessing.
const PORT = +(process.env.CDP_PORT || 9335);

(async () => {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find((t) => t.type === 'page' && /studio\.tripo3d/.test(t.url));
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const pending = new Map();
  ws.addEventListener('message', (ev) => {
    const j = JSON.parse(ev.data);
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
    setTimeout(() => { if (pending.delete(my)) reject(new Error('timeout')); }, 40000);
  });
  const ev = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error('JS ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
    return r.result.value;
  };

  await send('Runtime.enable');

  const st = await ev(`(() => {
    const out = {};
    // The 4-way mode switch: which button carries the active styling?
    const switcher = [...document.querySelectorAll('div')]
      .find(d => (d.className || '').toString().includes('rounded-25') && d.querySelectorAll('button').length === 4);
    if (switcher) {
      out.modeButtons = [...switcher.querySelectorAll('button')].map((b, i) => ({
        i,
        icon: (b.querySelector('[class*="i-tripo"]') || {}).className || '',
        cls: (b.className || '').toString().slice(0, 90),
        active: /c-black/.test((b.className || '').toString()),
      }));
      const indicator = switcher.querySelector('div[style*="transform"]');
      out.indicatorStyle = indicator ? indicator.getAttribute('style') : null;
    }
    // Prompt counter text
    const counter = [...document.querySelectorAll('*')].find(e => e.children.length === 0 && /^\\d+\\/1000$/.test((e.textContent || '').trim()));
    out.counter = counter ? counter.textContent.trim() : null;
    const ta = [...document.querySelectorAll('textarea')].filter(e => e.getBoundingClientRect().height > 40)[0];
    out.textLen = ta ? ta.value.length : -1;
    out.textHead = ta ? ta.value.slice(0, 80) : null;
    // Is the generate button showing the disabled treatment (opacity / aria)?
    const gen = [...document.querySelectorAll('button')].find(b => /^生成\\s*\\d*$/.test((b.innerText || '').trim().replace(/\\n/g, ' ')));
    if (gen) {
      const cs = getComputedStyle(gen);
      out.gen = { disabled: gen.disabled, aria: gen.getAttribute('aria-disabled'),
                  opacity: cs.opacity, pointerEvents: cs.pointerEvents,
                  cursor: cs.cursor, cls: (gen.className || '').toString().slice(0, 140) };
    }
    // Any validation message near the composer?
    out.hints = [...document.querySelectorAll('*')]
      .filter(e => e.children.length === 0 && /请|不能|至少|不足|需要|错误/.test((e.textContent || '').trim()) && (e.textContent || '').trim().length < 40)
      .map(e => (e.textContent || '').trim()).slice(0, 10);
    return out;
  })()`);
  console.log(JSON.stringify(st, null, 1));
  ws.close();
})().catch((e) => { console.error('FAIL ' + e.message); process.exit(1); });