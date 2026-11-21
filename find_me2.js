// Find the email predicate used by the reset/login dialog.
const fs = require('fs');
const t = fs.readFileSync('dl/diYq.js', 'utf8');

const at = t.indexOf('login.dialog.error.email`');
console.log('at', at);
// print backwards in windows so the helper definitions are visible
for (let off = 9000; off >= 1000; off -= 1000) {
  const chunk = t.slice(Math.max(0, at - off), at - off + 1000);
  const defs = [...chunk.matchAll(/(function|const|let)\s+([A-Za-z_$][\w$]*)\s*[=(]/g)].map(m => m[2]);
  console.log('\n--- window @ -' + off + ' defs:', [...new Set(defs)].join(' '));
}
// hunt every short helper that looks like an email test
const emailish = [...t.matchAll(/([A-Za-z_$][\w$]*)\s*=\s*[^;\n]{0,80}[^@\s]{1,20}@[^;\n]{0,120};/g)]
  .map(m => m[0]).filter(s => s.length < 260);
console.log('\n=== email-regex candidates ===');
for (const s of [...new Set(emailish)].slice(0, 20)) console.log(s);