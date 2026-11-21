// List the API calls the studio page made (method + url), skipping static assets.
const n = require('./netlog.json');
const skip = /_nuxt|\/_i18n\/|analytics|google|promotekit|fonts|\.css|\.png|\.webp|\.avif|\.woff|\.svg/i;
const rows = n.requests.filter(r => !skip.test(r.url));
for (const r of rows) console.log((r.status ?? '-') + '  ' + r.method + '  ' + r.type + '  ' + r.url.slice(0, 200));
console.log('\ntotal', rows.length);