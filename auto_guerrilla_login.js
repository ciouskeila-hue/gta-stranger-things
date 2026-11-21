const fs = require('fs');
const PORT = 9336;

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function main() {
  console.log('1. Creating guerrilla mailbox...');
  const initRes = await fetch('https://api.guerrillamail.com/ajax.php?f=get_email_address&lang=en');
  const initData = await initRes.json();
  const sid = initData.sid_token;
  const email = initData.email_addr;
  console.log(`Mailbox ready: ${email} (sid: ${sid})`);

  console.log('2. Connecting to browser CDP on port', PORT);
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find(t => t.type === 'page' && /rigging/.test(t.url)) ||
               list.find(t => t.type === 'page' && /tripo3d/.test(t.url));
  if (!page) throw new Error('No Tripo page found');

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

  // Poll guerrilla mail for 6-digit verification code
  console.log('5. Polling guerrilla mail for verification code...');
  let code = null;
  for (let i = 0; i < 30; i++) {
    await sleep(4000);
    try {
      const checkRes = await fetch(`https://api.guerrillamail.com/ajax.php?f=check_email&seq=0&sid_token=${sid}`);
      const checkData = await checkRes.json();
      const mailList = checkData.list || [];
      console.log(`[${(i+1)*4}s] Mails in inbox: ${mailList.length}`);
      if (mailList.length > 0) {
        const mailId = mailList[0].mail_id;
        const fetchRes = await fetch(`https://api.guerrillamail.com/ajax.php?f=fetch_email&email_id=${mailId}&sid_token=${sid}`);
        const mailContent = await fetchRes.json();
        const text = ((mailContent.mail_body || '') + ' ' + (mailContent.mail_subject || '')).replace(/<[^>]+>/g, ' ');
        const matches = text.match(/(?<!\d)(\d{6})(?!\d)/);
        if (matches) {
          code = matches[1];
          console.log(`>>> Received verification code: ${code} <<<`);
          break;
        }
      }
    } catch(e) {
      console.log('Poll error:', e.message);
    }
  }

  if (!code) {
    throw new Error('Failed to receive verification code in time');
  }

  // Type 6-digit OTP code into inputs
  console.log(`6. Typing code ${code} into page...`);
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
  fs.writeFileSync('C:\\Users\\pc\\gta-web\\dl\\auto_login_complete.png', Buffer.from(shot.data, 'base64'));
  console.log('7. Login submitted! Screenshot saved.');

  ws.close();
}

main().catch(console.error);
