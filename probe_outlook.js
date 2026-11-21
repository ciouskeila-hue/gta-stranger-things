// Probe outlook.tw: list its scripts and API endpoints.
(async () => {
  const r = await fetch('https://outlook.tw/', { redirect: 'follow' });
  const t = await r.text();
  const scripts = t.match(/<script[^>]*src="([^"]+)"/g) || [];
  console.log('STATUS', r.status, 'LEN', t.length);
  console.log('SCRIPTS:\n' + scripts.join('\n'));
  const api = t.match(/["'`](\/api\/[^"'`]+)/g) || [];
  console.log('API:\n' + [...new Set(api)].join('\n'));
  const domains = t.match(/mail-domains" content="([^"]*)"/);
  console.log('DOMAINS', domains && domains[1]);
  require('fs').writeFileSync('dl/outlook_tw.html', t);
  console.log('saved html');
})();