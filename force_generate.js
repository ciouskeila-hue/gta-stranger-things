const fs = require('fs');
const PORT = 9336;

(async () => {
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

  const closeEl = await send('Runtime.evaluate', {
    expression: `(() => {
      // Find the circular close button with SVG X at top right of the offer
      const allX = [...document.querySelectorAll('*')].filter(el => {
        const r = el.getBoundingClientRect();
        return r.width > 20 && r.width < 50 && r.height > 20 && r.height < 50 && r.top > 250 && r.top < 320 && r.left > 700 && r.left < 780;
      });
      return allX.map(e => ({ tag: e.tagName, class: e.className, x: e.getBoundingClientRect().left + e.getBoundingClientRect().width/2, y: e.getBoundingClientRect().top + e.getBoundingClientRect().height/2 }));
    })()`,
    returnByValue: true
  });
  console.log('Close elements found:', JSON.stringify(closeEl.result.value, null, 2));

  // If found, click it via DOM or mouse
  await send('Runtime.evaluate', {
    expression: `(() => {
      // Remove modal directly from DOM or click its button
      const offer = [...document.querySelectorAll('*')].find(e => (e.innerText||'').includes('Limited-time Offer') && e.getBoundingClientRect().width > 200);
      if (offer) {
        // find close button in or adjacent to offer
        const parentModal = offer.closest('div[class*="fixed"], div[class*="absolute"]') || offer.parentElement;
        const btn = parentModal ? parentModal.querySelector('button, svg') : null;
        if (btn) btn.click();
        else parentModal.remove();
        return 'modal handled';
      }
      return 'no offer found';
    })()`,
    returnByValue: true
  });

  await new Promise(r => setTimeout(r, 1000));

  // Also remove backdrop if any
  await send('Runtime.evaluate', {
    expression: `(() => {
      [...document.querySelectorAll('div')].forEach(d => {
        if (d.className.includes('bg-black-80') || d.className.includes('bg-black/80') || (window.getComputedStyle(d).position === 'fixed' && d.innerText.includes('Limited-time Offer'))) {
          d.remove();
        }
      });
    })()`
  });

  await new Promise(r => setTimeout(r, 500));

  // Now click Generate button directly via DOM click
  const genResult = await send('Runtime.evaluate', {
    expression: `(() => {
      const btn = [...document.querySelectorAll('button')].find(b => (b.innerText||'').includes('Generate') || (b.innerText||'').includes('生成'));
      if (btn) {
        btn.click();
        return 'clicked Generate button: ' + btn.innerText;
      }
      return 'Generate button not found';
    })()`,
    returnByValue: true
  });
  console.log('Generate result:', genResult.result.value);

  await new Promise(r => setTimeout(r, 5000));

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/tripo_task_started.png', Buffer.from(shot.data, 'base64'));

  const currentUrl = await send('Runtime.evaluate', { expression: 'location.href', returnByValue: true });
  console.log('Current URL after generate:', currentUrl.result.value);

  ws.close();
})().catch(console.error);
