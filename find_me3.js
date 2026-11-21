// Diagnose the browser-side email predicate directly: what does Tripo think of
// each candidate address, and what rule is bound to the login form?
const fs = require('fs');
const t = fs.readFileSync('dl/diYq.js', 'utf8');
const at = t.indexOf('login.dialog.error.email`');
// the helper used in `if(!me(f.value))` is defined in the same module; show
// the module head so its `const ... = ...` block is readable
const moduleStart = t.lastIndexOf('import', at) > -1 ? t.lastIndexOf('\nconst', at) : 0;
console.log(t.slice(Math.max(0, at - 4200), at - 3600));
console.log('\n\n=== 2 ===\n');
console.log(t.slice(Math.max(0, at - 3600), at - 3000));