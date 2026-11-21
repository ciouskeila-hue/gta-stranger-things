// Click a button on the isolated Edge page by its visible text.
//   node cdp_click.js <text>
const PORT = +(process.env.CDP_PORT || 9335);

async function main() {
  const want = process.argv[2];
  if (!want) throw new Error('usage: node cdp_click.js <text>');
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find(t => t.type === 'page' && /tripo|developers/.test(t.url)) ||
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
      const b = [...document.querySelectorAll('button')]
        .find(b => b.innerText.trim().toLowerCase() === want.toLowerCase());
      if (!b) return { ok: false, btns: [...document.querySelectorAll('button')].map(x => x.innerText.trim()) };
      b.click();
      return { ok: true };
    })()`,
    returnByValue: true, userGesture: true,
  });
  console.log(JSON.stringify(r.result.value));
  ws.close();
  process.exit(0);
}
main().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });