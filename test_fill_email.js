const fs = require('fs');
const PORT = 9336;

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function main() {
  const list = await (await fetch('http://127.0.0.1:' + PORT + '/json/list')).json();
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

  const testEmail = 'mikewheeler1983@gmail.com';
  console.log('Testing email input simulation with:', testEmail);

  const fillResult = await send('Runtime.evaluate', {
    expression: `(() => {
      const input = document.querySelector('input[type="email"]');
      if (!input) return { err: 'no input' };
      input.focus();

      // Native value setter
      const valueSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      valueSetter.call(input, ${JSON.stringify(testEmail)});

      // Dispatch full suite of events for Vue 3 v-model
      input.dispatchEvent(new Event('input', { bubbles: true, cancelable: true, composed: true }));
      input.dispatchEvent(new Event('change', { bubbles: true, cancelable: true, composed: true }));
      input.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true }));

      const btn = [...document.querySelectorAll('button')].find(b => (b.innerText || '').includes('Send Code'));

      return {
        inputValue: input.value,
        hasErrorClass: input.className.includes('#ff3e3e'),
        btnDisabled: btn ? btn.disabled || btn.getAttribute('aria-disabled') : 'no btn',
        btnClass: btn ? btn.className : ''
      };
    })()`,
    returnByValue: true
  });
  console.log('Fill result:', JSON.stringify(fillResult.result.value, null, 2));

  await sleep(1000);
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('C:\\Users\\pc\\gta-web\\dl\\test_email_filled.png', Buffer.from(shot.data, 'base64'));

  ws.close();
}

main().catch(console.error);
