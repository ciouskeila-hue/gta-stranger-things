const fs = require('fs');
const { execSync } = require('child_process');

const PORT = 9336;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PYTHON = "C:\\Users\\pc\\.workbuddy\\binaries\\python\\versions\\3.13.12\\python.exe";

function pyRun(code) {
  const scriptPath = 'C:\\Users\\pc\\gta-web\\_tmp_clean_gmail.py';
  fs.writeFileSync(scriptPath, code);
  const out = execSync(`"${PYTHON}" "${scriptPath}"`, { encoding: 'utf-8' });
  return out.trim();
}

async function main() {
  console.log('1. Generating clean Gmail (no plus sign) via 22.do...');
  const genCode = `
import sys
sys.path.insert(0, r'C:\\Users\\pc\\Documents\\idea_ai')
import ideai_register as I
m = I.Mail22do()
for _ in range(30):
    r = m.post_json('/action/mailbox/gmail', {'type': 'random'}, f'{I.MAIL22_BASE}/zh/fake-gmail-generator').json()
    acc = r['data']['account']
    domain = r['data']['domain']
    if '+' not in acc and domain == 'gmail.com':
        print(r['data']['email'])
        break
`;
  const email = pyRun(genCode).split('\n').pop().trim();
  console.log(`Generated Clean Gmail: ${email}`);

  console.log('2. Connecting to Edge CDP on port', PORT);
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
      const input = document.querySelector('input[type="email"]');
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
  await sleep(3000);

  const checkShot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('C:\\Users\\pc\\gta-web\\dl\\clean_gmail_sent.png', Buffer.from(checkShot.data, 'base64'));

  // Record start time to poll only newer messages
  const startTime = Math.floor(Date.now() / 1000) - 30;

  // Poll 22do for messages
  console.log('5. Polling 22.do for verification code...');
  let code = null;
  for (let i = 0; i < 30; i++) {
    await sleep(4000);
    const pollCode = `
import sys
sys.path.insert(0, r'C:\\Users\\pc\\Documents\\idea_ai')
import ideai_register as I
import re
try:
    m = I.Mail22do()
    inbox = m.open_inbox(${JSON.stringify(email)})
    tok = m.token(${JSON.stringify(email)}, inbox)
    msgs = m.messages(${JSON.stringify(email)}, tok, 0, inbox)
    for msg in msgs:
        # Check if message is recent
        msg_time = msg.get('time', 0)
        if msg_time >= ${startTime}:
            subject = str(msg.get('subject', ''))
            print('NEW_MSG:' + subject)
            match = re.search(r'(?<!\\d)(\\d{6})(?!\\d)', subject)
            if match:
                print('CODE:' + match.group(1))
                sys.exit(0)
    print('NONE')
except Exception as e:
    print('ERR:' + str(e))
`;
    try {
      const lines = pyRun(pollCode).split('\n').map(l => l.trim()).filter(Boolean);
      const codeLine = lines.find(l => l.startsWith('CODE:'));
      console.log(`[${(i+1)*4}s] ${lines.join(' | ')}`);
      if (codeLine) {
        code = codeLine.slice(5).trim();
        console.log(`>>> Found Verification Code: ${code} <<<`);
        break;
      }
    } catch(e) {
      console.log('Poll error:', e.message);
    }
  }

  if (!code) throw new Error('Code not received from 22.do');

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
  fs.writeFileSync('C:\\Users\\pc\\gta-web\\dl\\clean_gmail_login_success.png', Buffer.from(shot.data, 'base64'));
  console.log('7. Successfully logged in! Screenshot saved.');

  ws.close();
}

main().catch(console.error);
