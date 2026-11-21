// Dump the current Tripo studio page state: URL, credits, buttons, visible text.
const PORT = +(process.env.CDP_PORT || 9335);

async function main() {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find(t => t.type === 'page' && /studio\.tripo3d/.test(t.url));
  if (!page) throw new Error('no tripo page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const my = ++id;
    const on = ev => {
      const m = JSON.parse(ev.data);
      if (m.id !== my) return;
      ws.removeEventListener('message', on);
      m.error ? reject(new Error(JSON.stringify(m.error))) : resolve(m.result);
    };
    ws.addEventListener('message', on);
    ws.send(JSON.stringify({ id: my, method, params }));
  });
  await send('Runtime.enable');
  const EXPR = `(() => {
    const vis = el => { const r = el.getBoundingClientRect();
      return r.width > 4 && r.height > 4 && getComputedStyle(el).visibility !== 'hidden'; };
    const btns = [...document.querySelectorAll('button')].filter(vis)
      .map(b => b.innerText.replace(/\\s+/g, ' ').trim()).filter(Boolean);
    const txt = document.body.innerText.replace(/\\s+/g, ' ');
    return { url: location.href, creditHits: (txt.match(/积分|点数|credits?/gi) || []).slice(0, 12),
             buttons: [...new Set(btns)].slice(0, 40), tail: txt.slice(0, 600) };
  })()`;
  const r = await send('Runtime.evaluate', { expression: EXPR, returnByValue: true });
  console.log(JSON.stringify(r.result.value, null, 1));
  ws.close(); process.exit(0);
}
main().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });