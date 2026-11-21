const fs = require('fs');
(async () => {
  const PORT = 9336;
  const list = await (await fetch('http://127.0.0.1:' + PORT + '/json/list')).json();
  const page = list.find(t => t.type === 'page' && /rigging/.test(t.url));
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
  await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: 'C:\\Users\\pc\\Downloads' });

  // Click Export button
  console.log('Clicking bottom purple Export button...');
  const res = await send('Runtime.evaluate', {
    expression: "(() => {\n  const btn = [...document.querySelectorAll('button')].find(b => (b.innerText || '').includes('Export'));\n  if (btn) { btn.click(); return { clicked: true, text: btn.innerText }; }\n  return { clicked: false };\n})()",
    returnByValue: true
  });
  console.log('Export click result:', JSON.stringify(res.result.value));

  await new Promise(r => setTimeout(r, 2000));
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('C:\\Users\\pc\\gta-web\\dl\\after_export_btn_click.png', Buffer.from(shot.data, 'base64'));

  // Inspect any modal that opened
  const modalInfo = await send('Runtime.evaluate', {
    expression: "(() => {\n  const btns = [...document.querySelectorAll('button')].map(b => ({\n    text: (b.innerText || '').trim(),\n    r: b.getBoundingClientRect()\n  })).filter(b => b.r.width > 20 && b.r.height > 20);\n  return btns;\n})()",
    returnByValue: true
  });
  console.log('Buttons on screen:', JSON.stringify(modalInfo.result.value, null, 2));

  // Find any export/download button in modal and click it
  const downloadBtn = await send('Runtime.evaluate', {
    expression: "(() => {\n  const btn = [...document.querySelectorAll('button')].find(b => {\n    const t = (b.innerText || '').trim();\n    const r = b.getBoundingClientRect();\n    return t.includes('Export') && r.top < 940 && r.left < 1000;\n  });\n  if (btn) { btn.click(); return { clicked: true, text: btn.innerText }; }\n  return { clicked: false };\n})()",
    returnByValue: true
  });
  console.log('Modal download button click:', JSON.stringify(downloadBtn.result.value));

  await new Promise(r => setTimeout(r, 5000));

  ws.close();
})().catch(console.error);
