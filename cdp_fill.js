// Fill the Tripo sign-in form and click "Send Code", using the isolated Edge.
//   node cdp_fill.js <email>
//
// The page is a React form: setting .value alone does not update its state, so
// each field is driven through the native value setter and a dispatched input
// event.
const PORT = +(process.env.CDP_PORT || 9335);

async function main() {
  const email = process.argv[2];
  if (!email) throw new Error('usage: node cdp_fill.js <email>');

  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.filter(t => t.type === 'page' && t.webSocketDebuggerUrl)
                   .find(p => p.url.includes('tripo')) || list.find(t => t.type === 'page');
  if (!page) throw new Error('no page');

  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const my = ++id;
    const onmsg = ev => {
      const m = JSON.parse(ev.data);
      if (m.id !== my) return;
      ws.removeEventListener('message', onmsg);
      m.error ? reject(new Error(JSON.stringify(m.error))) : resolve(m.result);
    };
    ws.addEventListener('message', onmsg);
    ws.send(JSON.stringify({ id: my, method, params }));
    setTimeout(() => reject(new Error('timeout ' + method)), 30000);
  });

  await send('Runtime.enable');
  const out = await send('Runtime.evaluate', {
    expression: `(() => {
      const email = ${JSON.stringify(email)};
      const inputs = [...document.querySelectorAll('input')];
      const report = inputs.map(i => ({
        type: i.type, name: i.name, ph: i.placeholder, id: i.id,
      }));
      const set = (el, v) => {
        const proto = Object.getPrototypeOf(el);
        const desc = Object.getOwnPropertyDescriptor(proto, 'value');
        desc.set.call(el, v);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      };
      const emailEl = inputs.find(i => /email|mail/i.test(i.type + i.name + i.placeholder + i.id))
                   || inputs.find(i => i.type === 'text' || i.type === 'email');
      if (!emailEl) return { ok: false, why: 'no email input', report };
      set(emailEl, email);
      // the code field is the password input; leave it empty for now
      const btns = [...document.querySelectorAll('button')].map(b => b.innerText.trim());
      const sendBtn = [...document.querySelectorAll('button')]
        .find(b => /send code|send/i.test(b.innerText));
      return { ok: !!sendBtn, filled: emailEl.value, report, btns,
               disabled: sendBtn ? sendBtn.disabled : null };
    })()`,
    returnByValue: true, awaitPromise: true, userGesture: true,
  });
  console.log(JSON.stringify(out.result.value, null, 1));
  ws.close();
  process.exit(0);
}

main().catch(e => { console.error('FAIL: ' + e.message); process.exit(1); });