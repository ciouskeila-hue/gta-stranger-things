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

  // Click top right 'Sign up/Log in' button
  console.log('Clicking top right Sign up/Log in button...');
  const res = await send('Runtime.evaluate', {
    expression: `(() => {
      const b = [...document.querySelectorAll('button, a')].find(x => (x.innerText||'').includes('Sign up/Log in'));
      if (b) { b.click(); return { ok: true, text: b.innerText }; }
      return { ok: false };
    })()`,
    returnByValue: true
  });
  console.log('Clicked Sign up button:', res.result.value);
  await new Promise(r => setTimeout(r, 2000));

  // Now click 'Continue with Email'
  console.log('Clicking Continue with Email inside dialog...');
  const emailOpt = await send('Runtime.evaluate', {
    expression: `(() => {
      const b = [...document.querySelectorAll('button')].find(x => (x.innerText||'').includes('Continue with Email'));
      if (b) { b.click(); return { ok: true, text: b.innerText }; }
      return { ok: false };
    })()`,
    returnByValue: true
  });
  console.log('Clicked email option:', emailOpt.result.value);
  await new Promise(r => setTimeout(r, 1500));

  // Enter email address
  console.log('Entering email address...');
  const inputRes = await send('Runtime.evaluate', {
    expression: `(() => {
      const i = document.querySelector('input[type=email], input');
      if (i) {
        const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
        s.call(i, 'mike_kzrdxbjf@euploading.com');
        i.dispatchEvent(new Event('input', {bubbles:true}));
        i.dispatchEvent(new Event('change', {bubbles:true}));
        return { ok: true, val: i.value };
      }
      return { ok: false };
    })()`,
    returnByValue: true
  });
  console.log('Input result:', inputRes.result.value);
  await new Promise(r => setTimeout(r, 1000));

  // Click send code / continue
  console.log('Clicking send code button...');
  const sendRes = await send('Runtime.evaluate', {
    expression: `(() => {
      const b = [...document.querySelectorAll('button')].find(x => {
        const t = (x.innerText||'').trim();
        return t.includes('Send') || t.includes('发送') || t.includes('Continue') || t.includes('继续') || t.includes('Get Code');
      });
      if (b) { b.click(); return { ok: true, text: b.innerText }; }
      return { ok: false };
    })()`,
    returnByValue: true
  });
  console.log('Send button result:', sendRes.result.value);

  await new Promise(r => setTimeout(r, 3000));
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('C:\\Users\\pc\\gta-web\\dl\\modal_login_step.png', Buffer.from(shot.data, 'base64'));

  ws.close();
})().catch(console.error);
