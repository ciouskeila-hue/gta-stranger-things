// Locate the `me` validator definition inside the auth bundle.
const fs = require('fs');
const t = fs.readFileSync('dl/diYq.js', 'utf8');

// the module scope around the login dialog defines helpers as `function me(...)`
const pats = [
  /function me\([^)]*\)\s*\{[^}]{0,1200}\}/g,
  /const me\s*=\s*[^;]{0,600};/g,
  /let me\s*=\s*[^;]{0,600};/g,
];
for (const p of pats) {
  const m = t.match(p);
  if (m) { console.log('===', p.source.slice(0, 30)); m.forEach(s => console.log(s.slice(0, 1400), '\n---')); }
}
// also show the whole area around the dialog that uses me(f.value)
const at = t.indexOf('login.dialog.error.email`');
const chunk = t.slice(Math.max(0, at - 9000), at);
const idx = chunk.lastIndexOf('function me');
console.log('=== nearest function me before use ===', idx);
if (idx >= 0) console.log(chunk.slice(idx, idx + 1200));