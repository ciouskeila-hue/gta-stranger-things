// tools/ab_sum.js — anim_ab.js 的结果：按 result.json 的 shots 把 <label>-<n>.jpg 复制成 anim-<关>-<名字>.jpg，打印量数
//   node tools\ab_sum.js <label> <关>        例：node tools\ab_sum.js abB-m01 m01
const fs = require('fs'), path = require('path');
const D = 'C:\\Users\\pc\\nancy-shots', [label, lv] = process.argv.slice(2);
const r = JSON.parse(fs.readFileSync(path.join(D, label + '-result.json'), 'utf8'));
const PY = { '麦克': 'mike', '威尔': 'will', '乔伊斯': 'joyce', '霍普': 'hopper', '卢卡斯': 'lucas', '达斯汀': 'dustin', '值班副手': 'deputy' };
for (const s of r.shots || []) {
  const m = /^(\d+): (.*)$/.exec(s); if (!m) continue;
  let n = m[2]; for (const [k, v] of Object.entries(PY)) n = n.split(k).join(v);
  if (n === 'end' || /^\d+$/.test(n)) continue;
  const src = path.join(D, `${label}-${m[1]}.jpg`), dst = path.join(D, `anim-${lv}-${n}.jpg`);
  if (fs.existsSync(src)) { fs.copyFileSync(src, dst); console.log('SHOT', dst); }
}
for (const x of r.notes || []) if (x.moment || x.ab || x.apErr || x.STUCK) console.log('NOTE', JSON.stringify(x).slice(0, 700));
console.log('FAIL', r.fail || '-', 'ERRS', JSON.stringify(r.errs || []).slice(0, 600), 'SECS', r.secs);
