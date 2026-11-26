// tests/anim_sum.js — 汇总 anim_probe 结果：node tests/anim_sum.js an-m01 an-m02 ...
//   按 问题类型 × 角色 聚合：次数、最大值、阶段、是否在过场
const fs = require('fs'), path = require('path');
const OUT = 'C:\\Users\\pc\\nancy-shots';
for (const lab of process.argv.slice(2)) {
  const f = path.join(OUT, lab + '-result.json');
  if (!fs.existsSync(f)) { console.log('### ' + lab + '  (无结果)'); continue; }
  const r = JSON.parse(fs.readFileSync(f, 'utf8'));
  const an = (r.notes.find(n => n && n.anim) || {}).anim;
  const ap = r.notes.filter(n => n && (n.apErr || n.ap || n.done || n.result)).map(n => JSON.stringify(n).slice(0, 160));
  console.log(`### ${lab}  ${r.secs}s  errs=${(r.errs || []).length} fail=${r.fail ? r.fail.slice(0, 120) : ''}`);
  for (const e of (r.errs || []).slice(0, 4)) console.log('  E: ' + e.slice(0, 200));
  for (const a of ap.slice(-3)) console.log('  N: ' + a);
  if (!an) { console.log('  (没有 anim 数据)'); continue; }
  console.log(`  samples=${an.samples} stalls=${an.stalls ?? '-'} faded=${an.faded ?? '-'} cuts=${an.cuts ?? '-'} soles=${(an.soles || []).join(' ')} err=${an.err || ''}`);
  const g = {};
  for (const i of an.issues) {
    const k = i.k + ' | ' + i.who; const o = g[k] = g[k] || { n: 0, max: 0, ev: [] };
    o.n += i.n; o.max = Math.max(o.max, i.max); o.ev.push(`${i.t0}s/${i.phase}${i.cine ? '*' : ''}/${i.clip}${i.info ? '/' + (Array.isArray(i.info) ? i.info.join(',') : i.info) : ''}:${(+i.max).toFixed(2)}`);
  }
  for (const [k, o] of Object.entries(g).sort()) console.log(`  ${k.padEnd(28)} n=${String(o.n).padStart(4)} max=${o.max.toFixed(2).padStart(6)}  ${o.ev.slice(0, 8).join('  ')}${o.ev.length > 8 ? ' …+' + (o.ev.length - 8) : ''}`);
}
