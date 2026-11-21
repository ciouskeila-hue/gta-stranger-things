const fs = require('fs');
const { execSync } = require('child_process');

const PORT = 9336;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PYTHON = "C:\\Users\\pc\\.workbuddy\\binaries\\python\\versions\\3.13.12\\python.exe";

function pyRun(code) {
  const scriptPath = 'C:\\Users\\pc\\gta-web\\_tmp_flow.py';
  fs.writeFileSync(scriptPath, code);
  const out = execSync(`"${PYTHON}" "${scriptPath}"`, { encoding: 'utf-8' });
  return out.trim();
}

async function main() {
  console.log('1. Connecting to Edge on port', PORT);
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

  console.log('2. Generating clean Gmail via 22.do...');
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
  console.log(`Generated email: ${email}`);

  // Close any existing modal
  console.log('3. Opening clean login dialog...');
  await send('Runtime.evaluate', {
    expression: `(() => {
      const xBtn = [...document.querySelectorAll('button, div')].find(b => (b.innerText || '').trim() === '✕' || (b.innerText || '').trim() === '×');
      if (xBtn) xBtn.click();
    })()`
  });
  await sleep(1000);

  // Click Export to trigger modal
  await send('Runtime.evaluate', {
    expression: `(() => {
      const exp = [...document.querySelectorAll('button')].find(b => (b.innerText || '').includes('Export'));
      if (exp) exp.click();
    })()`
  });
  await sleep(1500);

  // Click Continue with Email
  await send('Runtime.evaluate', {
    expression: `(() => {
      const b = [...document.querySelectorAll('button')].find(x => (x.innerText || '').includes('Continue with Email'));
      if (b) b.click();
    })()`
  });
  await sleep(1500);

  // Type new email
  console.log(`4. Filling email: ${email}`);
  await send('Runtime.evaluate', {
    expression: `(() => {
      const input = document.querySelector('input[type="email"]');
      if (!input) return false;
      input.focus();
      const valSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      valSetter.call(input, ${JSON.stringify(email)});
      input.dispatchEvent(new Event('input', { bubbles: true, cancelable: true }));
      input.dispatchEvent(new Event('change', { bubbles: true, cancelable: true }));
      return true;
    })()`
  });
  await sleep(500);

  // Click Send Code
  console.log('5. Clicking Send Code...');
  await send('Runtime.evaluate', {
    expression: `(() => {
      const btn = [...document.querySelectorAll('button')].find(b => (b.innerText || '').includes('Send Code'));
      if (btn) btn.click();
    })()`
  });

  console.log('6. Polling 22.do for verification code...');
  let code = null;
  for (let i = 0; i < 30; i++) {
    await sleep(3000);
    const pollCode = `
import sys, re
sys.path.insert(0, r'C:\\Users\\pc\\Documents\\idea_ai')
import ideai_register as I
try:
    m = I.Mail22do()
    inbox = m.open_inbox(${JSON.stringify(email)})
    tok = m.token(${JSON.stringify(email)}, inbox)
    msgs = m.messages(${JSON.stringify(email)}, tok, 0, inbox)
    for msg in msgs:
        if 'Tripo' in str(msg.get('subject', '')):
            mid = msg.get('messageId')
            body = m.eml(mid, inbox)
            v_match = re.search(r'https://22\\.do/view/[A-Za-z0-9+/=]+', body)
            if v_match:
                v_res = m.get(v_match.group(0))
                lines = [l.strip() for l in v_res.text.splitlines() if l.strip()]
                for idx, l in enumerate(lines):
                    if re.match(r'^\\d{6}$', l):
                        print('CODE:' + l)
                        sys.exit(0)
    print('WAITING')
except Exception as e:
    print('ERR:' + str(e))
`;
    try {
      const lines = pyRun(pollCode).split('\n').map(l => l.trim()).filter(Boolean);
      const codeLine = lines.find(l => l.startsWith('CODE:'));
      console.log(`[${(i+1)*3}s] ${lines.join(' | ')}`);
      if (codeLine) {
        code = codeLine.slice(5).trim();
        console.log(`>>> GOT CODE: ${code} <<<`);
        break;
      }
    } catch(e) {
      console.log('Poll loop error:', e.message);
    }
  }

  if (!code) throw new Error('Code fetch timeout');

  // Paste OTP code using clipboard paste event
  console.log(`7. Pasting OTP code ${code} into pin-input...`);
  await send('Runtime.evaluate', {
    expression: `(() => {
      const firstCell = document.querySelector('input[aria-label="pin input 1 of 6"]');
      if (!firstCell) return false;
      firstCell.focus();
      const dt = new DataTransfer();
      dt.setData('text/plain', ${JSON.stringify(code)});
      const pasteEvt = new ClipboardEvent('paste', {
        clipboardData: dt,
        bubbles: true,
        cancelable: true
      });
      firstCell.dispatchEvent(pasteEvt);
      return true;
    })()`
  });

  // Also fill hidden input if present
  await send('Runtime.evaluate', {
    expression: `(() => {
      const hidden = document.querySelector('input[aria-hidden="true"]');
      if (hidden) {
        const valSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
        valSetter.call(hidden, ${JSON.stringify(code)});
        hidden.dispatchEvent(new Event('input', { bubbles: true }));
        hidden.dispatchEvent(new Event('change', { bubbles: true }));
      }
    })()`
  });

  await sleep(4000);
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('C:\\Users\\pc\\gta-web\\dl\\paste_login_result.png', Buffer.from(shot.data, 'base64'));
  console.log('Done! Screenshot saved.');

  ws.close();
}

main().catch(console.error);
