(async () => {
  const st = await (await fetch('/api/captcha', { credentials: 'include' })).text();
  const r = await fetch('/api/emails?mailbox=' + encodeURIComponent('8xoxujhp@outlook.tw'), { credentials: 'include' });
  const txt = await r.text();
  return { captcha: st.slice(0, 120), status: r.status, body: txt.slice(0, 600) };
})()