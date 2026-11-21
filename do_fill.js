// Fill the Tripo email-code login box and press send.
// Written directly as UTF-8 — running this through PowerShell string
// concatenation turns the Chinese matching text into mojibake.
const ADDR = 'gta33e9qx@fldubai.com';
(() => {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  const inputs = [...document.querySelectorAll('input')];
  // the login box is the email-typed, on-screen input
  const box = inputs.find(i => i.type === 'email' && i.getBoundingClientRect().width > 100);
  if (!box) return { ok: false, why: 'email input not found', types: inputs.map(i => i.type) };
  setter.call(box, ADDR);
  box.dispatchEvent(new Event('input', { bubbles: true }));
  box.dispatchEvent(new Event('change', { bubbles: true }));
  const btns = [...document.querySelectorAll('button')]
    .filter(b => b.getBoundingClientRect().width > 100);
  // the send button is the wide yellow one right under the box
  const near = btns.map(b => ({ b, r: b.getBoundingClientRect() }))
    .filter(o => o.r.top > box.getBoundingClientRect().top && o.r.top < box.getBoundingClientRect().bottom + 140)
    .sort((a, c) => a.r.top - c.r.top)[0];
  if (!near) return { ok: false, why: 'no button under box', btns: btns.map(b => b.innerText) };
  near.b.click();
  return { ok: true, value: box.value, clicked: (near.b.innerText || '').trim() };
})()