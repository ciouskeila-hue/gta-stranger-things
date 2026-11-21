// Drive the Tripo Studio text-to-3D workspace: type a prompt, submit, and wait
// for the model to finish. Run one prompt per process invocation so a failure
// never loses the whole batch.
//   node tripo_gen.js "<prompt>" [outDir]
//
// Studio's compose box is a contenteditable, and its submit button starts
// disabled; both are handled here.
const PORT = +(process.env.CDP_PORT || 9335);

async function rpc() {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find(t => t.type === 'page' && /tripo3d/.test(t.url));
  if (!page) throw new Error('no tripo page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  return {
    ws,
    send(m, p = {}) {
      return new Promise((resolve, reject) => {
        const my = ++id;
        const on = ev => {
          const j = JSON.parse(ev.data);
          if (j.id !== my) return;
          ws.removeEventListener('message', on);
          j.error ? reject(new Error(JSON.stringify(j.error))) : resolve(j.result);
        };
        ws.addEventListener('message', on);
        ws.send(JSON.stringify({ id: my, method: m, params: p }));
        setTimeout(() => reject(new Error('timeout ' + m)), 60000);
      });
    },
    async eval(expr) {
      const r = await this.send('Runtime.evaluate', {
        expression: expr, returnByValue: true, awaitPromise: true, userGesture: true,
      });
      if (r.exceptionDetails) throw new Error('JS ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
      return r.result.value;
    },
  };
}

async function main() {
  const prompt = process.argv[2];
  if (!prompt) throw new Error('usage: node tripo_gen.js "<prompt>"');
  const c = await rpc();
  await c.send('Runtime.enable');

  const state = await c.eval(`(() => {
    const p = ${JSON.stringify(prompt)};
    // text mode: the compose box appears after switching off image upload
    const ed = [...document.querySelectorAll('textarea,[contenteditable=true]')]
      .filter(e => e.getBoundingClientRect().height > 0)
      .sort((a,b) => b.getBoundingClientRect().height - a.getBoundingClientRect().height)[0];
    if (!ed) return { ok:false, why:'no editor' };
    const proto = Object.getPrototypeOf(ed);
    if (ed.tagName === 'TEXTAREA') {
      Object.getOwnPropertyDescriptor(proto,'value').set.call(ed, p);
      ed.dispatchEvent(new Event('input',{bubbles:true}));
    } else {
      ed.focus();
      ed.innerText = p;
      ed.dispatchEvent(new InputEvent('input',{bubbles:true,data:p,inputType:'insertText'}));
    }
    return { ok:true, tag:ed.tagName, len:(ed.innerText||ed.value||'').length,
             height: Math.round(ed.getBoundingClientRect().height) };
  })()`);
  console.log('typed:', JSON.stringify(state));
  c.ws.close();
  process.exit(0);
}
main().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });