// Enter the device code on the Tripo "Authorize Tripo CLI" page and approve.
//   node cdp_authorize.js <device-code>
const PORT = +(process.env.CDP_PORT || 9335);

async function main() {
  const code = process.argv[2];
  if (!code) throw new Error('usage: node cdp_authorize.js <code>');
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find(t => t.type === 'page' && /cli-auth/.test(t.url)) ||
               list.find(t => t.type === 'page' && /tripo|developers/.test(t.url));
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
      const code = ${JSON.stringify(code)};
      const inputs = [...document.querySelectorAll('input')];
      const el = inputs.find(i => /code/i.test(i.placeholder + i.name + i.id)) || inputs[0];
      if (!el) return { ok: false, why: 'no input', inputs: inputs.length };
      const proto = Object.getPrototypeOf(el);
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, code);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return { ok: true, filled: el.value,
               btns: [...document.querySelectorAll('button')].map(b => b.innerText.trim()) };
    })()`,
    returnByValue: true, userGesture: true,
  });
  console.log(JSON.stringify(r.result.value));
  ws.close();
  process.exit(0);
}
main().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });