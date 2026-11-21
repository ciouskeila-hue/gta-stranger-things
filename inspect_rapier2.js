const fs = require('fs');
const src = fs.readFileSync('C:/Users/pc/gta-web/web/vendor/rapier/rapier.mjs', 'utf8');

// find the identifier exported as `init`
const exp = src.match(/export\{([^}]*)\}/)[1];
const pair = exp.split(',').map(s => s.trim()).find(s => /\sas\sinit$/.test(s));
console.log('init export line:', pair);
const local = pair.split(/\s+as\s+/)[0];
console.log('local name:', local);

// locate its definition
for (const re of [
  new RegExp(`(?:async\\s+)?function\\s+${local.replace(/\$/g,'\\$')}\\s*\\(`),
  new RegExp(`(?:const|let|var)\\s+${local.replace(/\$/g,'\\$')}\\s*=`),
]) {
  const m = src.match(re);
  if (m) { console.log('def at', m.index, '=>', src.slice(m.index, m.index + 300)); break; }
}
// what does the default export look like (used by rapier_wasm3d.js)?
const d = exp.split(',').map(s => s.trim()).find(s => /\sas\sdefault$/.test(s));
console.log('default pair:', d);
if (d) {
  const dl = d.split(/\s+as\s+/)[0];
  const re2 = new RegExp(`(?:const|let|var|function)\\s+${dl.replace(/\$/g,'\\$')}`);
  const m2 = src.match(re2);
  console.log('default local def at', m2 && m2.index);
}