// Type a prompt into Tripo Studio's model composer and press generate.
//   node tripo_prompt.js "<prompt>" [--submit]
//
// The composer is a TEXTAREA inside the model panel; a hidden INPUT sits over
// it purely as an upload target, so the visible TEXTAREA is the right node.
const PORT = +(process.env.CDP_PORT || 9335);

async function ctx() {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find(t => t.type === 'page' && /tripo3d/.test(t.url));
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
    setTimeout(() => reject(new Error('timeout ' + m)), 45000);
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

async function main() {
  const prompt = process.argv[2];
  const submit = process.argv.includes('--submit');
  if (!prompt) throw new Error('usage: node tripo_prompt.js "<prompt>" [--submit]');
  const c = await ctx();

  const typed = await c.eval(`(() => {
    const p = ${JSON.stringify(prompt)};
    const ta = [...document.querySelectorAll('textarea')]
      .filter(e => e.getBoundingClientRect().height > 40)[0];
    if (!ta) return { ok:false, why:'no textarea' };
    const proto = Object.getPrototypeOf(ta);
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(ta, p);
    ta.dispatchEvent(new Event('input', { bubbles:true }));
    ta.dispatchEvent(new Event('change', { bubbles:true }));
    const btn = [...document.querySelectorAll('button')]
      .find(b => /生成\\s*\\d+/.test((b.innerText||'').trim()));
    return { ok:true, len:ta.value.length, btn: btn ? btn.innerText.trim() : null,
             disabled: btn ? btn.disabled : null };
  })()`);
  console.log('typed:', JSON.stringify(typed));
  if (submit && typed.ok) {
    const r = await c.eval(`(() => {
      const btn = [...document.querySelectorAll('button')]
        .find(b => /生成\\s*\\d+/.test((b.innerText||'').trim()));
      if (!btn) return 'no button';
      if (btn.disabled) return 'disabled';
      btn.click();
      return 'submitted';
    })()`);
    console.log('submit:', r);
  }
  c.ws.close();
  process.exit(0);
}
main().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });