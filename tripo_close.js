// Close the Tripo upsell dialog with a REAL mouse click on its × button.
//
// The dialog's overlay sets the page inert, so elementFromPoint() returns <html>
// for anything behind it and a programmatic .click() on 暂不 is ignored by the
// framework. The × is a real button; clicking it with dispatchMouseEvent is what
// a person does, and it is the only path that works here.
const PORT = +(process.env.CDP_PORT || 9335);
const fs = require('fs');

(async () => {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find((t) => t.type === 'page' && /studio\.tripo3d/.test(t.url));
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const send = (m, p = {}) => new Promise((resolve, reject) => {
    const my = ++id;
    const on = (ev) => {
      const j = JSON.parse(ev.data);
      if (j.id !== my) return;
      ws.removeEventListener('message', on);
      if (j.error) reject(new Error(JSON.stringify(j.error)));
      else resolve(j.result);
    };
    ws.addEventListener('message', on);
    ws.send(JSON.stringify({ id: my, method: m, params: p }));
    setTimeout(() => reject(new Error('timeout ' + m)), 40000);
  });
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });

  const ev = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error('JS ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
    return r.result.value;
  };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  async function clickAt(x, y) {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none' });
    await sleep(100);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await sleep(70);
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
    await sleep(700);
  }

  // The × sits at the top-right of the dialog card. Find it geometrically: the
  // smallest non-empty-or-icon button that is inside a fixed, viewport-sized
  // container and near the card's top-right corner.
  const find = await ev(`(() => {
    const cands = [];
    for (const el of document.querySelectorAll('button, [role="button"], div, span, svg')) {
      const r = el.getBoundingClientRect();
      if (r.width < 10 || r.width > 70 || r.height < 10 || r.height > 70) continue;
      const st = getComputedStyle(el);
      if (st.display === 'none' || st.visibility === 'hidden' || +st.opacity < 0.2) continue;
      // must live inside a dialog-ish fixed layer
      let p = el, fixedLayer = false;
      for (let i = 0; i < 12 && p; i++) {
        if (getComputedStyle(p).position === 'fixed') { fixedLayer = true; break; }
        p = p.parentElement;
      }
      if (!fixedLayer) continue;
      // top-right region of the viewport
      if (r.x < innerWidth * 0.55 || r.y > innerHeight * 0.35) continue;
      cands.push({ tag: el.tagName, cls: (el.className || '').toString().slice(0, 70),
                   x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2),
                   w: Math.round(r.width), h: Math.round(r.height) });
    }
    return cands.slice(0, 25);
  })()`);
  console.log('candidates near top-right of a fixed layer:');
  for (const c of find) console.log('  ', c.tag, c.w + 'x' + c.h, '@', c.x + ',' + c.y, '.', c.cls);

  // Prefer a near-square small element (the × glyph) that is furthest right.
  const icon = find
    .filter((c) => Math.abs(c.w - c.h) <= 10 && c.w <= 40)
    .sort((a, b) => b.x - a.x)[0];
  const target = icon || find.sort((a, b) => b.x - a.x)[0];
  if (!target) { console.log('no close affordance found'); ws.close(); return; }

  console.log(`clicking ${target.tag} at ${target.x},${target.y}`);
  await clickAt(target.x, target.y);
  await sleep(1200);

  const after = await ev(`(() => ({
    blocked: (() => { const el = document.elementFromPoint(191, 764); return el ? el.tagName : null; })(),
    hasDialog: !!document.querySelector('[role="dialog"]'),
    text: document.body.innerText.slice(0, 120)
  }))()`);
  console.log('after click:', JSON.stringify(after));

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('C:\\Users\\pc\\gta-web\\dl\\tripo_closed.png', Buffer.from(shot.data, 'base64'));
  ws.close();
})().catch((e) => { console.error('FAIL ' + e.message); process.exit(1); });