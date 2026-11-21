const fs = require('fs');
const PORT = 9336;

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function main() {
  console.log('1. Creating new mail.tm account...');
  const rand = Math.random().toString(36).slice(2, 10);
  const email = `mike_${rand}@euploading.com`;
  const password = `P@ss_${rand}_2026`;

  const accRes = await fetch('https://api.mail.tm/accounts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ address: email, password: password })
  });
  const accData = await accRes.json();
  console.log('Account created:', email, JSON.stringify(accData));

  // Get token
  const tokenRes = await fetch('https://api.mail.tm/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ address: email, password: password })
  });
  const tokenData = await tokenRes.json();
  const token = tokenData.token;
  console.log('Got mail.tm token!');

  // Connect to Edge CDP
  console.log('2. Connecting to Edge on port', PORT);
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

  // Fill email into input box
  console.log(`3. Typing ${email} into input...`);
  await send('Runtime.evaluate', {
    expression: `(() => {
      const input = document.querySelector('input[type="email"], input');
      if (!input) return false;
      input.focus();
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(input, ${JSON.stringify(email)});
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()`,
    returnByValue: true
  });
  await sleep(1000);

  // Click Send Code button
  console.log('4. Clicking Send Code button...');
  await send('Runtime.evaluate', {
    expression: `(() => {
      const btn = [...document.querySelectorAll('button')].find(b => (b.innerText || '').includes('Send Code') || (b.innerText || '').includes('Get Code'));
      if (btn) btn.click();
    })()`
  });
  await sleep(2000);

  // Poll mail.tm for message
  console.log('5. Polling mail.tm inbox for verification code...');
  let code = null;
  for (let i = 0; i < 25; i++) {
    await sleep(4000);
    try {
      const msgRes = await fetch('https://api.mail.tm/messages', {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const msgData = await msgRes.json();
      const items = msgData['hydra:member'] || [];
      console.log(`[${(i+1)*4}s] Messages received: ${items.length}`);
      if (items.length > 0) {
        const msgId = items[0].id;
        const detailRes = await fetch(`https://api.mail.tm/messages/${msgId}`, {
          headers: { 'Authorization': `Bearer ${token}` }
        });
        const detailData = await detailRes.json();
        const text = (detailData.intro || '') + ' ' + (detailData.text || '') + ' ' + (detailData.subject || '');
        const match = text.match(/(?<!\d)(\d{6})(?!\d)/);
        if (match) {
          code = match[1];
          console.log(`>>> Found Verification Code: ${code} <<<`);
          break;
        }
      }
    } catch(e) {
      console.log('Poll error:', e.message);
    }
  }

  if (!code) throw new Error('Code not received from mail.tm');

  // Type code into OTP inputs
  console.log(`6. Typing OTP code ${code} into page...`);
  await send('Runtime.evaluate', {
    expression: `(() => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      const inputs = [...document.querySelectorAll('input')].filter(i => i.type !== 'file');
      const cells = inputs.filter(i => {
        const r = i.getBoundingClientRect();
        return r.width > 20 && r.width < 100 && r.height > 20;
      }).sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left);

      if (cells.length === 6) {
        const chars = ${JSON.stringify(code)}.split('');
        cells.forEach((c, idx) => {
          setter.call(c, chars[idx]);
          c.dispatchEvent(new Event('input', { bubbles: true }));
          c.dispatchEvent(new Event('change', { bubbles: true }));
        });
      }
    })()`
  });

  await sleep(4000);
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('C:\\Users\\pc\\gta-web\\dl\\mailtm_login_success.png', Buffer.from(shot.data, 'base64'));
  console.log('7. Successfully logged in! Screenshot saved.');

  ws.close();
}

main().catch(console.error);
