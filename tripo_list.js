// Read the asset grid on /zh/assets: every card's name, date and link.
const PORT = +(process.env.CDP_PORT || 9335);
const fs = require('fs');

(async () => {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find((t) => t.type === 'page' && /studio\.tripo3d/.test(t.url));
  if (!page) throw new Error('no studio page');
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
  await send('Page.enable');
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  const here = await ev('location.href');
  if (!/\/assets/.test(String(here))) {
    await send('Page.navigate', { url: 'https://studio.tripo3d.ai/zh/assets' });
    await sleep(14000);
  }
  await ev(`(async () => {
    const sc = [...document.querySelectorAll('*')].filter(e => e.scrollHeight > e.clientHeight + 100 && e.clientHeight > 200);
    for (const s of sc) { s.scrollTop = s.scrollHeight; await new Promise(r => setTimeout(r, 600)); }
    return sc.length;
  })()`);
  await sleep(2500);

  const out = await ev(`(() => {
    const cards = [];
    const seen = new Set();
    for (const a of document.querySelectorAll('a[href*="/workspace/generate/"], a[href*="/assets/"]')) {
      const href = a.getAttribute('href');
      if (!href || seen.has(href)) continue;
      seen.add(href);
      const t = (a.innerText || '').replace(/\\s+/g, ' ').trim();
      cards.push({ href, text: t.slice(0, 80) });
    }
    const imgs = [...document.querySelectorAll('img')]
      .map(i => ({ alt: i.alt, src: (i.src || '').slice(0, 120) }))
      .filter(o => o.src && !/logo|avatar|icon/i.test(o.src));
    return { cards, imgs: imgs.slice(0, 20), text: document.body.innerText.replace(/\\n+/g, ' | ').slice(0, 2000) };
  })()`);
  console.log(JSON.stringify(out, null, 1));
  ws.close();
  process.exit(0);
})().catch((e) => { console.error('FAIL ' + e.message); process.exit(1); });