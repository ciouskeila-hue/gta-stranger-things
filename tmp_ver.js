const fs = require('fs');
const s = fs.readFileSync('web/vendor/three.module.min.js', 'utf8');
// find a version-looking literal
const cands = [...s.matchAll(/"(\d{3})"/g)].map(m => m[1]);
console.log('3-digit literals:', [...new Set(cands)].slice(0, 12).join(','));
const m = s.match(/REVISION/);
console.log('idx', m && m.index, 'len', s.length);
// three sets REVISION via a variable assigned a numeric-ish string; search for '17x'
const v = [...s.matchAll(/[^\w]((?:1[0-9]{2})(?:dev|alpha|beta)?\d*)[^\w]/g)].map(x => x[1]);
console.log('versionish:', [...new Set(v)].slice(0, 20).join(','));