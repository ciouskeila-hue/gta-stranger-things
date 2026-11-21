// Click the first element whose innerText exactly matches, on the isolated Edge.
//   node cdp_text.js "<text>"
const PORT = +(process.env.CDP_PORT || 9335);

async function main() {
  const want = process.argv[2];
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find(t => t.type === 'page' && /tripo/.test(t.url)) ||
               list.find(t => t.type === 'page');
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
    setTimeout(() => reject(new Error('timeout ' + m)), 30000);
  });
  await send('Runtime.enable');
  const r = await send('Runtime.evaluate', {
    expression: `(() => {
      const want = ${JSON.stringify(want)};
      const cands = [...document.querySelectorAll('button,a,div,span,li')]
        .filter(e => (e.innerText || '').trim() === want);
      if (!cands.length) {
        // fall back to the deepest element containing the text
        const all = [...document.querySelectorAll('*')]
          .filter(e => (e.innerText || '').trim() === want);
        if (!all.length) return { ok: false, why: 'not found' };
        cands.push(all[all.length - 1]);
      }
      const el = cands[cands.length - 1];
      el.click();
      return { ok: true, tag: el.tagName, txt: (el.innerText || '').trim().slice(0, 40) };
    })()`,
    returnByValue: true, userGesture: true,
  });
  console.log(JSON.stringify(r.result.value));
  ws.close();
  process.exit(0);
}
main().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });