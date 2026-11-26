// 对白核对：node tests/chk_lines.js <lv文件> <剧本起始行> <剧本结束行>
const fs = require('fs');
const [,, file, a, b] = process.argv;
const src = fs.readFileSync(file, 'utf8');
const seg = fs.readFileSync(__dirname + '/../docs_script.md', 'utf8').split('\n').slice(+a - 1, +b).join('\n');
const lines = [...seg.matchAll(/\*\*([^*]+?)\*\*「([^」]+)」/g)].map(m => [m[1], m[2]]);
const miss = lines.filter(([, t]) => !src.includes(t));
console.log('script lines', lines.length, 'missing', miss.length);
for (const [w, t] of miss) console.log(' MISSING', w, t);
const all = new Set(lines.map(x => x[1]));
const says = [...src.matchAll(/say\(\s*['"`]([^'"`]+)['"`]\s*,\s*['"`]([^'"`]+)['"`]/g)].map(m => [m[1], m[2]]);
// 剧本里还有「**霍普**（电台）「…」」和叙述里直接引的「…」两种写法，也算原句
const anyQuoted = new Set([...seg.matchAll(/「([^」]+)」/g)].map(m => m[1]));
const extra = says.filter(([, t]) => !all.has(t) && !anyQuoted.has(t));
console.log('say calls', says.length, 'not in script', extra.length);
for (const [w, t] of extra) console.log(' EXTRA', w, t);
