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

  // Click back button or close modal and re-open to fresh email input
  console.log('3. Navigating back to email input...');
  await send('Runtime.evaluate', {
    expression: `(() => {
      // Find back arrow button
      const backBtn = document.querySelector('svg.i-ri\\\\:arrow-left-line, [class*="arrow-left"]') ||
                      [...document.querySelectorAll('div, span, button')].find(x => x.innerText === '←');
      if (backBtn) backBtn.click();
    })()`
  });
  await sleep(1000);

  // If back didn't work, close modal via X and click Export again
  const needsReopen = await send('Runtime.evaluate', {
    expression: `!document.querySelector('input[type="email"]')`,
    returnByValue: true
  });
  if (needsReopen.result.value) {
    console.log('Re-opening login modal...');
    await send('Runtime.evaluate', {
      expression: `(() => {
        const xBtn = [...document.querySelectorAll('button, div')].find(b => (b.innerText || '').trim() === '✕' || (b.innerText || '').trim() === '×');
        if (xBtn) xBtn.click();
      })()`
    });
    await sleep(1000);
    await send('Runtime.evaluate', {
      expression: `(() => {
        const exp = [...document.querySelectorAll('button')].find(b => (b.innerText || '').includes('Export'));
        if (exp) exp.click();
      })()`
    });
    await sleep(1000);
    await send('Runtime.evaluate', {
      expression: `(() => {
        const b = [...document.querySelectorAll('button')].find(x => (x.innerText || '').includes('Continue with Email'));
        if (b) b.click();
      })()`
    });
    await sleep(1000);
  }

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

  const sendTime = Math.floor(Date.now() / 1000);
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
            # Find 22.do iframe view link
            v_match = re.search(r'https://22\.do/view/[A-Za-z0-9+/=]+', body)
            if v_match:
                v_res = m.get(v_match.group(0))
                # Look for 6-digit code in the view content
                # Tripo code is displayed in a dedicated <p> with large font / style
                for c in re.findall(r'\\b\\d{6}\\b', v_res.text):
                    if c not in ('000000', '333333', '111111', '142537', '154341'):
                        print('CODE:' + c)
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
        console.log(`>>> GOT VERIFICATION CODE: ${code} <<<`);
        break;
      }
    } catch(e) {
      console.log('Poll loop error:', e.message);
    }
  }

  if (!code) throw new Error('Verification code timed out');

  // Type OTP code natively into cells immediately
  console.log(`7. Instantly typing OTP code ${code} natively...`);
  const cells = await send('Runtime.evaluate', {
    expression: `(() => {
      const inputs = [...document.querySelectorAll('input')].filter(i => i.type !== 'file');
      const list = inputs.filter(i => {
        const r = i.getBoundingClientRect();
        return r.width > 20 && r.width < 100 && r.height > 20;
      }).sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left);
      return list.map(i => {
        const r = i.getBoundingClientRect();
        return { x: r.x + r.width/2, y: r.y + r.height/2 };
      });
    })()`,
    returnByValue: true
  });

  for (let i = 0; i < code.length; i++) {
    const char = code[i];
    const cell = cells.result.value[i];
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: cell.x, y: cell.y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: cell.x, y: cell.y, button: 'left' });
    await sleep(50);

    const vk = 48 + parseInt(char);
    await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', windowsVirtualKeyCode: vk, text: char, unmodifiedText: char });
    await send('Input.dispatchKeyEvent', { type: 'char', text: char, unmodifiedText: char });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', windowsVirtualKeyCode: vk });
    await sleep(80);
  }

  console.log('8. Waiting for login completion...');
  await sleep(4000);

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('C:\\Users\\pc\\gta-web\\dl\\fast_login_success.png', Buffer.from(shot.data, 'base64'));
  console.log('Done! Screenshot saved.');

  ws.close();
}

main().catch(console.error);
