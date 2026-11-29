// tools/voice_lines.js — 抽出关卡里的台词（L.say / L.sayBg / say），写到 web/assets/voice/<file>.lines.json
//   node tools/voice_lines.js web/act1.js            → 新的台词加进去，已有的英文翻译 / 音色不动
//   每句的 id = 说话人 + 中文的 hash：中文改了就是新的一句（旧录音不会被错配）
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const src = process.argv[2] || 'web/act1.js';
const code = fs.readFileSync(src, 'utf8');
const out = path.join('web/assets/voice', path.basename(src, '.js') + '.lines.json');
const old = fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')) : { speakers: {}, lines: [] };
const byId = new Map(old.lines.map(l => [l.id, l]));
const re = /\b(?:L\.)?(say|sayBg)\(\s*(['"`])((?:\\.|(?!\2).)*)\2\s*,\s*(['"`])((?:\\.|(?!\4).)*)\4/g;
const lines = []; const seen = new Set(); let m;
while ((m = re.exec(code))) {
  const who = m[3], zh = m[5].replace(/\\(.)/g, '$1');
  if (m[4] === '`' && zh.includes('${')) { console.warn('skip template line', who, zh.slice(0, 30)); continue; }
  const id = crypto.createHash('sha1').update(who + '|' + zh).digest('hex').slice(0, 10);
  if (seen.has(id)) continue; seen.add(id);
  const ln = code.slice(0, m.index).split('\n').length;
  const prev = byId.get(id);
  lines.push(Object.assign({ id, who, zh, en: '', line: ln, bg: m[1] === 'sayBg' }, prev ? { en: prev.en, dur: prev.dur, note: prev.note } : {}, { line: ln }));
}
const speakers = old.speakers || {};
for (const l of lines) { const k = l.who.replace(/（.*）/, ''); if (!speakers[k]) speakers[k] = { voice: '', note: '' }; }
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify({ src, speakers, lines }, null, 1));
console.log(out, lines.length, 'lines,', lines.filter(l => !l.en).length, 'without English;', 'speakers:', Object.keys(speakers).join(' '));
