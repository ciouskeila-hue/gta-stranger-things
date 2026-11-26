// tests/auto_digest.js — 把 auto-summary.txt 压成每关一行：用时 / 报错 / 结果 / 走到哪一段 / 失败次数 / 卡住点
const fs = require('fs');
const txt = fs.existsSync(process.argv[2]) ? fs.readFileSync(process.argv[2], 'utf8').replace(/^\uFEFF/, '') : '';
const blocks = txt.split(/^### /m).slice(1);
for (const b of blocks) {
  const lines = b.split(/\r?\n/).filter(Boolean);
  const [id, secs] = lines[0].split(/\s+/);
  const errs = (lines[0].match(/errs=(\d+)/) || [])[1];
  const E = lines.filter(l => l.trim().startsWith('E:')).map(l => l.trim().slice(3, 160));
  const notes = lines.filter(l => l.trim().startsWith('{')).map(l => { try { return JSON.parse(l.trim()); } catch (e) { return null; } }).filter(Boolean);
  const phases = notes.filter(n => n.phase).map(n => n.phase);
  const done = notes.find(n => n.next || n.finished);
  const stuck = notes.filter(n => n.STUCK).map(n => (n.STUCK.a + (n.STUCK.lab ? ':' + n.STUCK.lab : n.STUCK.why ? ':' + n.STUCK.why : '') + ' @' + (n.s && n.s.phase) + ' «' + ((n.s && n.s.obj) || '').slice(0, 40) + '»'));
  const end = notes.find(n => n.end) || {};
  const fails = end.fails || [];
  const res = done ? (done.next ? 'PASS→' + done.next : 'PASS(finish)') : 'TIMEOUT';
  console.log(`${id.padEnd(5)} ${secs.padStart(5)} errs=${errs || 0} ${res} last=${phases[phases.length - 1] || '-'} phases=${phases.length} fails=${fails.length}` +
    (fails.length ? ` [${[...new Set(fails)].map(f => f.slice(0, 40)).join(' | ')}]` : '') +
    (stuck.length ? `\n      STUCK ${[...new Set(stuck)].slice(0, 2).join(' || ')}` : '') +
    (E.length ? `\n      E ${E.slice(0, 2).join(' || ')}` : ''));
}
if (/=== DONE ===/.test(txt)) console.log('=== DONE ===');
