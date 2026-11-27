// tools/fix_standins.js — 早期没有专属模型时，乔伊斯用卡拉、霍普用埃里克、威尔用麦克顶替（还给衣服调了色）。
//   现在三人都有模型了：换成 joyce / hopper / will，去掉给替身加的 tint 和 0.96 缩放
const fs = require('fs');
const files = fs.readdirSync('web').filter(f => /^lv-.*\.js$/.test(f)).map(f => 'web/' + f);
const swaps = [[/L\.actor\('carla', \{ name: '乔伊斯'/g, "L.actor('joyce', { name: '乔伊斯'"], [/L\.actor\('eric', \{ name: '霍普'/g, "L.actor('hopper', { name: '霍普'"], [/L\.actor\('mike', \{ name: '威尔'/g, "L.actor('will', { name: '威尔'"],
  [/L\.actor\('eric', \{ player: true, name: '霍普' \}\)/g, "L.actor('hopper', { player: true, name: '霍普' })"]];
let total = 0;
for (const f of files) {
  let s = fs.readFileSync(f, 'utf8'); const s0 = s; let n = 0;
  for (const [re, to] of swaps) s = s.replace(re, () => { n++; return to; });
  // tint(joyce, …); / tint(will, …);  （变量就是上面这几个人）
  s = s.replace(/[ \t]*tint\((joyce|will), [0-9.]+, 0x[0-9a-f]+\);[ \t]*/g, (m) => { n++; return ''; });
  // willActor 里的 tint(a, …) 和缩放
  s = s.replace(/(function willActor\(L\) \{ const a = L\.actor\('will', \{ name: '威尔' \}\); )tint\(a, [0-9.]+, 0x[0-9a-f]+\); if \(a\.ok\) a\.root\.scale\.setScalar\(0\.96\); (return a; \})/g, (m, a, b) => { n++; return a + b; });
  s = s.replace(/^[ \t]*\r?\n(?=[ \t]*\r?\n)/gm, '');
  if (s !== s0) { fs.writeFileSync(f, s); console.log(f, n, 'edits'); total += n; }
}
console.log('total', total);
