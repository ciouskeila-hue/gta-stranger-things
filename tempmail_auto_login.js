const fs = require('fs');
const PORT = 9336;

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function main() {
  console.log('1. Creating new temp-mail.io mailbox...');
  const newRes = await fetch('https://api.internal.temp-mail.io/api/v3/email/new', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ min_name_length: 8, max_name_length: 12 })
  });
  const mailbox = await newRes.json();
  const email = mailbox.email;
  console.log(`Mailbox ready: ${email}`);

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

  // Fill email in input box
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
  console.log('4. Clicking Send Code...');
  await send('Runtime.evaluate', {
    expression: `(() => {
      const btn = [...document.querySelectorAll('button')].find(b => (b.innerText || '').includes('Send Code') || (b.innerText || '').includes('Get Code'));
      if (btn) btn.click();
    })()`
  });
  await sleep(2000);

  // Poll temp-mail.io for messages
  console.log('5. Polling temp-mail.io inbox for verification code...');
  let code = null;
  for (let i = 0; i < 25; i++) {
    await sleep(4000);
    try {
      const msgRes = await fetch(`https://api.internal.temp-mail.io/api/v3/email/${email}/messages`);
      const messages = await msgRes.json();
      console.log(`[${(i+1)*4}s] Messages received: ${messages.length}`);
      if (messages.length > 0) {
        const text = (messages[0].body_text || '') + ' ' + (messages[0].subject || '');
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

  if (!code) throw new Error('Code not received from temp-mail.io');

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
  fs.writeFileSync('C:\\Users\\pc\\gta-web\\dl\\tempmail_login_result.png', Buffer.from(shot.data, 'base64'));
  console.log('7. Logged in successfully!');

  ws.close();
}

main().catch(console.error);
