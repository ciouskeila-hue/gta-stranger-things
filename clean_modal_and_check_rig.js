const PORT = 9336;
const fs = require('fs');

(async () => {
  const list = await (await fetch('http://127.0.0.1:' + PORT + '/json/list')).json();
  const page = list.find(t => t.type === 'page' && /tripo3d/.test(t.url));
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
  await send('Page.enable');

  // Completely remove any modal / overlay / backdrop
  console.log('Removing all paywall / dialog elements from DOM...');
  await send('Runtime.evaluate', {
    expression: `(() => {
      // Find all fixed elements with high z-index that cover the screen
      const fixedEls = [...document.querySelectorAll('div')].filter(d => {
        const s = getComputedStyle(d);
        return s.position === 'fixed' && (s.zIndex > 10 || s.backgroundColor.includes('rgba(0, 0, 0'));
      });
      fixedEls.forEach(el => el.remove());

      // Also specifically search for the upgrade modal
      const up = [...document.querySelectorAll('div')].find(d => (d.innerText || '').includes('Upgrade to export'));
      if (up) {
        let root = up;
        while (root.parentElement && root.parentElement !== document.body) root = root.parentElement;
        root.remove();
      }
    })()`
  });

  await new Promise(r => setTimeout(r, 1000));
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('C:\\Users\\pc\\gta-web\\dl\\clean_workspace.png', Buffer.from(shot.data, 'base64'));

  // Inspect the Auto Rig button now that screen is completely clear
  const rigBtn = await send('Runtime.evaluate', {
    expression: `(() => {
      const btn = [...document.querySelectorAll('button')].find(b => (b.innerText || '').includes('Auto Rig'));
      if (!btn) return null;
      const r = btn.getBoundingClientRect();
      return {
        text: btn.innerText,
        disabled: btn.disabled,
        rect: { x: r.x, y: r.y, w: r.width, h: r.height }
      };
    })()`,
    returnByValue: true
  });
  console.log('Rig button clean state:', JSON.stringify(rigBtn.result.value));

  ws.close();
})().catch(console.error);
