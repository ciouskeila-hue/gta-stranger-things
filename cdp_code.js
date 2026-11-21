// Fill the 6-digit verification code and submit the Tripo sign-in form.
//   node cdp_code.js <code>
const PORT = +(process.env.CDP_PORT || 9335);

async function main() {
  const code = process.argv[2];
  if (!code) throw new Error('usage: node cdp_code.js <code>');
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
      const code = ${JSON.stringify(code)};
      const inputs = [...document.querySelectorAll('input')];
      const el = inputs.find(i => /6-digit|code/i.test(i.placeholder + i.name + i.id))
              || inputs.find(i => i.type === 'text' && !/email/i.test(i.placeholder));
      if (!el) return { ok: false, inputs: inputs.map(i => i.placeholder) };
      const proto = Object.getPrototypeOf(el);
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, code);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      const btn = [...document.querySelectorAll('button')]
        .find(b => /^sign in$/i.test(b.innerText.trim()));
      if (!btn) return { ok: false, why: 'no sign in button', filled: el.value };
      if (btn.disabled) return { ok: false, why: 'button disabled', filled: el.value };
      btn.click();
      return { ok: true, filled: el.value };
    })()`,
    returnByValue: true, userGesture: true,
  });
  console.log(JSON.stringify(r.result.value));
  ws.close();
  process.exit(0);
}
main().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });