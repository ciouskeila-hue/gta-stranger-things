(() => {
  const vis = el => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 4 && r.height > 4 && s.visibility !== 'hidden' && s.display !== 'none';
  };
  const inputs = [...document.querySelectorAll('input')].filter(vis).map(i => ({
    type: i.type, name: i.name, placeholder: i.placeholder, id: i.id,
    autocomplete: i.autocomplete, cls: (i.className || '').toString().slice(0, 60),
  }));
  const btns = [...document.querySelectorAll('button, a[role=button], [class*=btn]')]
    .filter(vis).map(b => (b.innerText || '').replace(/\s+/g, ' ').trim()).filter(Boolean);
  return {
    url: location.href,
    loggedIn: !/登录|注册|Sign in|Log in/i.test(document.body.innerText),
    inputs, buttons: [...new Set(btns)].slice(0, 30),
    text: document.body.innerText.replace(/\s+/g, ' ').slice(0, 400),
  };
})()