const fs = require('fs');
const PORT = 9336;

(async () => {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find(t => t.type === 'page' && /google/.test(t.url));
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise(r => ws.onopen = r);
  let id = 0;
  const send = (m, p={}) => new Promise((res, rej) => {
    const my = ++id;
    const h = ev => {
      const msg = JSON.parse(ev.data);
      if (msg.id === my) { ws.removeEventListener('message', h); msg.error ? rej(msg.error) : res(msg.result); }
    };
    ws.addEventListener('message', h);
    ws.send(JSON.stringify({id: my, method: m, params: p}));
  });
  await send('Runtime.enable');

  // Find candidate 7 or search for vhv / action figure
  const target = await send('Runtime.evaluate', {
    expression: `(() => {
      const img = [...document.querySelectorAll('img')].find(i => (i.alt||'').includes('Action Figure') && (i.alt||'').includes('Mike'));
      if (!img) return null;
      const a = img.closest('a');
      const r = img.getBoundingClientRect();
      return {
        alt: img.alt,
        href: a ? a.href : null,
        x: r.left + r.width/2,
        y: r.top + r.height/2
      };
    })()`,
    returnByValue: true
  });
  console.log('Target figure:', JSON.stringify(target.result.value, null, 2));

  if (target.result.value) {
    const { x, y } = target.result.value;
    console.log(`Clicking target figure at ${x}, ${y}...`);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
    await new Promise(r => setTimeout(r, 2500));

    // Get the high-res image from the preview panel
    const highRes = await send('Runtime.evaluate', {
      expression: `(() => {
        const sideImgs = [...document.querySelectorAll('img')].filter(i => {
          const r = i.getBoundingClientRect();
          return r.width > 200 && r.height > 200 && (i.src.startsWith('http') || i.src.startsWith('data:image'));
        });
        return sideImgs.map(i => ({ src: i.src.slice(0, 100), fullSrc: i.src, w: i.naturalWidth, h: i.naturalHeight }));
      })()`,
      returnByValue: true
    });
    console.log('Side panel high-res:', JSON.stringify(highRes.result.value, null, 2));

    if (highRes.result.value && highRes.result.value[0]) {
      const best = highRes.result.value.reduce((a, b) => (a.w * a.h > b.w * b.h ? a : b));
      if (best.fullSrc.startsWith('data:image')) {
        const b64 = best.fullSrc.replace(/^data:image\/[^;]+;base64,/, '');
        fs.writeFileSync('dl/mike_ref_action_figure.png', Buffer.from(b64, 'base64'));
        console.log(`Saved high-res data URL (${best.w}x${best.h}) to dl/mike_ref_action_figure.png`);
      } else {
        console.log('High res HTTP URL:', best.fullSrc);
      }
    }
  }

  ws.close();
})().catch(console.error);
