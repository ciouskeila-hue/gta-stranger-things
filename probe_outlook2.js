// Pull outlook.tw's client scripts and list their API calls.
(async () => {
  for (const f of ['/js/app-router.js', '/js/mock.js', '/js/auth-guard.js']) {
    try {
      const r = await fetch('https://outlook.tw' + f);
      const t = await r.text();
      const name = 'dl/outlook_' + f.split('/').pop();
      require('fs').writeFileSync(name, t);
      const api = [...new Set((t.match(/[`'"](\/api\/[^`'"\\]+)/g) || []))].map(s => s.slice(1));
      console.log('===', f, r.status, 'len', t.length, '->', name);
      console.log(api.slice(0, 40).join('\n'));
    } catch (e) { console.log('ERR', f, e.message); }
  }
})();