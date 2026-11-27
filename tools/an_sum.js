// tools/an_sum.js — 汇总 anim_probe 结果：node tools/an_sum.js an-m01
const r = require(`C:/Users/pc/nancy-shots/${process.argv[2]}-result.json`);
const a = (r.notes.find(n => n.anim) || {}).anim || {};
console.log('secs', r.secs, 'shots', r.shots.length, 'errs', JSON.stringify(r.errs).slice(0, 300));
console.log('samples', a.samples, 'err', a.err);
const g = {};
for (const i of a.issues || []) {
  const k = i.k + ' | ' + i.who;
  const e = g[k] = g[k] || { n: 0, sec: 0, max: 0, clips: new Set(), phases: new Set(), at: [] };
  e.n++; e.sec += i.t1 - i.t0 + 0.1; e.max = Math.max(e.max, i.max); e.clips.add(i.clip); e.phases.add(i.phase + (i.cine ? '*' : '')); if (e.at.length < 4) e.at.push(i.t0 + (i.info ? '(' + i.info + ')' : ''));
}
for (const [k, v] of Object.entries(g).sort((x, y) => y[1].sec - x[1].sec))
  console.log(k.padEnd(22), 'x' + v.n, v.sec.toFixed(1) + 's', 'max', v.max.toFixed(2), '|', [...v.clips].slice(0, 5).join(','), '|', [...v.phases].join(','), '| t', v.at.join(' '));
console.log('CLIPS', JSON.stringify(a.clips).slice(0, 1500));
if (a.talk) console.log('TALK(deg/s)', a.talk.map(x => x.join(':')).join(' '));
console.log('NOTES', JSON.stringify(r.notes.filter(n => !n.anim)).slice(0, 800));
