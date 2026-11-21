// Dump every modal layer currently open, with its own buttons.
//
// The whole page reports pointer-events:none, which is what Radix-style dialogs
// do to the rest of the document while one is open. So something is still open
// even though the gift dialog looked closed. Print the candidates and their
// buttons, then click the most likely dismiss control with a real mouse event.
const PORT = +(process.env.CDP_PORT || 9335);
const fs = require('fs');

(async () => {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find((t) => t.type === 'page' && /studio\.tripo3d/.test(t.url));
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const pending = new Map();
  ws.addEventListener('message', (ev) => {
    const j = JSON.parse(ev.data);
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
    setTimeout(() => { if (pending.delete(my)) reject(new Error('timeout')); }, 40000);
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

  const dump = await ev(`(() => {
    const out = { bodyPE: getComputedStyle(document.body).pointerEvents, layers: [] };
    for (const el of document.querySelectorAll('div, section, dialog')) {
      const st = getComputedStyle(el);
      if (st.position !== 'fixed') continue;
      const r = el.getBoundingClientRect();
      if (r.width < 200 || r.height < 200) continue;
      if (st.display === 'none' || st.visibility === 'hidden') continue;
      if (+st.opacity < 0.05) continue;
      out.layers.push({
        cls: (el.className || '').toString().slice(0, 120),
        z: st.zIndex,
        rect: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)],
        pe: st.pointerEvents,
        text: (el.innerText || '').trim().slice(0, 90).replace(/\\n+/g, ' | '),
        btns: [...el.querySelectorAll('button')].map((b) => {
          const br = b.getBoundingClientRect();
          return { t: (b.innerText || '').trim().slice(0, 20),
                   icon: (b.querySelector('[class*="i-tripo"]') || {}).className || '',
                   x: Math.round(br.x + br.width / 2), y: Math.round(br.y + br.height / 2),
                   w: Math.round(br.width), h: Math.round(br.height) };
        }).slice(0, 10),
      });
    }
    return out;
  })()`);
  console.log(JSON.stringify(dump, null, 1));

  // Click the dismiss control of the topmost layer, by real mouse.
  const top = dump.layers[dump.layers.length - 1];
  let tgt = null;
  if (top) {
    tgt = top.btns.find((b) => /暂不|稍后|关闭|取消|跳过/.test(b.t))
       || top.btns.find((b) => /i-tripo:close/.test(b.icon));
  }
  if (tgt) {
    console.log(`clicking "${tgt.t || 'close icon'}" at ${tgt.x},${tgt.y}`);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: tgt.x, y: tgt.y, button: 'none' });
    await sleep(120);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: tgt.x, y: tgt.y, button: 'left', clickCount: 1 });
    await sleep(70);
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: tgt.x, y: tgt.y, button: 'left', clickCount: 1 });
    await sleep(1800);
  } else {
    console.log('no dismiss control found in the top layer');
  }

  const after = await ev(`(() => ({
    bodyPE: getComputedStyle(document.body).pointerEvents,
    mainPE: (() => { const m = document.querySelector('main'); return m ? getComputedStyle(m).pointerEvents : null; })(),
    btnPE: (() => {
      const b = [...document.querySelectorAll('button')].find(x => /^生成\\s*\\d*$/.test((x.innerText || '').trim().replace(/\\n/g, ' ')));
      return b ? getComputedStyle(b).pointerEvents : null;
    })(),
    fixedLayers: [...document.querySelectorAll('div')].filter(d => getComputedStyle(d).position === 'fixed'
      && d.getBoundingClientRect().width > innerWidth * 0.9
      && getComputedStyle(d).display !== 'none').length
  }))()`);
  console.log('after:', JSON.stringify(after));

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('C:\\Users\\pc\\gta-web\\dl\\tripo_after_close.png', Buffer.from(shot.data, 'base64'));
  ws.close();
})().catch((e) => { console.error('FAIL ' + e.message); process.exit(1); });