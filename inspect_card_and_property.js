const fs = require('fs');
(async () => {
  const PORT = 9336;
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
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
  await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: 'C:\\Users\\pc\\gta-web\\dl' });

  // In the right panel, find the 'i' icon or details on Mike card (around x: 1795, y: 256)
  // Let's inspect all elements inside the top-right card (left: 1783, top: 157, width: 104, height: 104)
  const cardElements = await send('Runtime.evaluate', {
    expression: `(() => {
      const card = document.querySelector('img[src*="1b252d22"]') ? document.querySelector('img[src*="1b252d22"]').closest('div[class*="group"], div[class*="relative"]') : null;
      if (!card) return null;
      return [...card.querySelectorAll('*')].map(el => {
        const r = el.getBoundingClientRect();
        return {
          tag: el.tagName,
          className: el.className,
          text: el.innerText.trim(),
          left: Math.round(r.left),
          top: Math.round(r.top),
          width: Math.round(r.width),
          height: Math.round(r.height)
        };
      }).filter(el => el.width > 0 && el.height > 0);
    })()`,
    returnByValue: true
  });
  console.log('Card elements:', JSON.stringify(cardElements.result.value, null, 2));

  // Also check if clicking 'Property' tab (x: 1838, y: 88) displays the model download / rig settings
  console.log('Clicking Property tab at (1838, 88)...');
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 1838, y: 88, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 1838, y: 88, button: 'left', clickCount: 1 });

  await new Promise(r => setTimeout(r, 2000));

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_property_tab.png', Buffer.from(shot.data, 'base64'));

  const propText = await send('Runtime.evaluate', {
    expression: `(() => {
      const panel = document.querySelector('aside, div[class*="sidebar"]') || document.body;
      return {
        text: panel.innerText.slice(0, 500),
        buttons: [...panel.querySelectorAll('button')].map(b => b.innerText.trim()).filter(Boolean)
      };
    })()`,
    returnByValue: true
  });
  console.log('Property panel text:', JSON.stringify(propText.result.value, null, 2));

  ws.close();
})().catch(console.error);
