const fs = require('fs');
const src = fs.readFileSync('C:/Users/pc/gta-web/web/vendor/rapier/rapier.mjs', 'utf8');
console.log('len', src.length);
const exp = src.match(/export\{([^}]*)\}/);
if (exp) {
  const names = exp[1].split(',').map(s => s.trim().split(/\s+as\s+/).pop());
  console.log('export count', names.length);
  console.log('has init:', names.includes('init'));
  console.log('init-ish:', names.filter(n => /init|wasm|default/i.test(n)));
  console.log('first 20:', names.slice(0, 20).join(', '));
}
console.log('inline b64 wasm:', /AGFzbQ/.test(src));
console.log('mentions rapier_wasm3d:', /rapier_wasm3d/.test(src));
const m = src.match(/export default[^;]{0,80}/);
console.log('default export:', m ? m[0] : 'none');
// how is init implemented?
const i = src.indexOf('async function init');
console.log('init fn at', i);
if (i > 0) console.log(src.slice(i, i + 400));
