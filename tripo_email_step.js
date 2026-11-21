// Fill the Tripo email-login box with an address and press send.
//   node tripo_email_step.js <address> [port] [code]
// With no code: submits the address. With a code: types the code and submits.
const PORT = +(process.argv[3] || 9336);
const ADDR = process.argv[2];
const CODE = process.argv[4] || null;

async function main() {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find(t => t.type === 'page' && /tripo3d/.test(t.url));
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
    setTimeout(() => reject(new Error('timeout ' + method)), 60000);
  });
  await send('Runtime.enable');
  const expr = async code => {
    const r = await send('Runtime.evaluate', { expression: code, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 500));
    return r.result.value;
  };

  const SET = `const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;`;

  if (!CODE) {
    const r = await expr(`(() => { ${SET}
      const box = [...document.querySelectorAll('input')].find(i =>
        i.type === 'email' && i.getBoundingClientRect().width > 100);
      if (!box) return { ok: false, why: 'no email box' };
      setter.call(box, ${JSON.stringify(ADDR)});
      box.dispatchEvent(new Event('input', { bubbles: true }));
      box.dispatchEvent(new Event('change', { bubbles: true }));
      box.focus();
      const btns = [...document.querySelectorAll('button')].filter(b => b.getBoundingClientRect().width > 100);
      const r0 = box.getBoundingClientRect();
      const near = btns.map(b => ({ b, r: b.getBoundingClientRect() }))
        .filter(o => o.r.top > r0.top && o.r.top < r0.bottom + 160)
        .sort((a, c) => a.r.top - c.r.top)[0];
      if (!near) return { ok: false, why: 'no send button' };
      near.b.click();
      return { ok: true, value: box.value, clicked: (near.b.innerText || '').trim() };
    })()`);
    console.log(JSON.stringify(r));
  } else {
    const r = await expr(`(() => { ${SET}
      const boxes = [...document.querySelectorAll('input')].filter(i =>
        i.getBoundingClientRect().width > 8 && i.type !== 'file' &&
        i.type !== 'email' && i.placeholder !== '搜索你想找的内容');
      const wide = boxes.filter(i => i.getBoundingClientRect().width > 250);
      if (wide.length) {
        setter.call(wide[0], ${JSON.stringify(CODE)});
        wide[0].dispatchEvent(new Event('input', { bubbles: true }));
        wide[0].dispatchEvent(new Event('change', { bubbles: true }));
      } else {
        const chars = ${JSON.stringify(CODE)}.split('');
        const cells = boxes.filter(i => i.getBoundingClientRect().width <= 70)
          .sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left);
        cells.forEach((c, k) => {
          if (k >= chars.length) return;
          setter.call(c, chars[k]);
          c.dispatchEvent(new Event('input', { bubbles: true }));
          c.dispatchEvent(new Event('change', { bubbles: true }));
        });
      }
      const btns = [...document.querySelectorAll('button')].filter(b => b.getBoundingClientRect().width > 80);
      const go = btns.find(b => /登录|验证|提交|确认|继续/.test(b.innerText || '')) || btns[btns.length - 1];
      if (go) go.click();
      return { ok: true, boxes: boxes.length, clicked: go ? (go.innerText || '').trim() : null };
    })()`);
    console.log(JSON.stringify(r));
  }
  ws.close(); process.exit(0);
}
main().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });