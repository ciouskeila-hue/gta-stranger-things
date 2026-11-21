const PORT = 9336;
const fs = require('fs');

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
  await send('Page.enable');

  // Click "全部接受" button (around x: 550, y: 768)
  const btn = await send('Runtime.evaluate', {
    expression: `(() => {
      const b = [...document.querySelectorAll('button')].find(x => (x.innerText||'').includes('全部接受'));
      if (b) {
        b.click();
        return 'clicked';
      }
      return 'not found';
    })()`,
    returnByValue: true
  });
  console.log('Accept result:', btn.result.value);

  await new Promise(r => setTimeout(r, 2500));

  // Now click on the 1st or 4th image (The Sideshow / Toyark 1/6 scale action figure which has standard standing A-pose)
  const imgData = await send('Runtime.evaluate', {
    expression: `(() => {
      // Find the image for "Official Details for Stranger Things Will, Mik..." or "Amazon.com: Stranger Things Mike"
      const imgs = [...document.querySelectorAll('img')].map(i => {
        const r = i.getBoundingClientRect();
        return {
          src: i.src,
          alt: i.alt,
          x: r.left + r.width/2,
          y: r.top + r.height/2,
          w: r.width,
          h: r.height
        };
      }).filter(i => i.w > 80 && i.h > 150);
      return imgs;
    })()`,
    returnByValue: true
  });
  console.log('Found full body images:', JSON.stringify(imgData.result.value, null, 2));

  // We can also directly capture a crop or open the high res image
  // Let's take screenshot of the search results to pick the best element
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('dl/google_results.png', Buffer.from(shot.data, 'base64'));

  ws.close();
})().catch(console.error);
