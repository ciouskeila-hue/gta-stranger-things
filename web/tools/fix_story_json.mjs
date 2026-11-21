import fs from 'node:fs';
const p = 'C:/Users/pc/gta-web/web/data/story.zh.json';
let s = fs.readFileSync(p, 'utf8');
s = s.replace(/0x([0-9a-fA-F]{6})/g, (m, h) => '"#' + h.toLowerCase() + '"');
fs.writeFileSync(p, s);
const d = JSON.parse(s);
let n = 0, total = 0, ids = [];
for (const c of d.chapters) {
  for (const sc of c.scenes) {
    n++; total += sc.lines.length;
    ids.push(...sc.lines.map(l => l.id));
    const sp = new Set(sc.lines.map(l => l.speaker));
    const castIds = new Set(sc.cast.map(x => x.id));
    const missing = [...sp].filter(x => !castIds.has(x) && x !== 'narrator');
    if (missing.length) console.log('MISSING CAST', sc.id, missing.join(','));
    console.log(c.id, sc.id, sc.lines.length, 'cast', sc.cast.map(x => x.id).join(','));
  }
}
console.log('scenes', n, 'lines', total, 'unique ids', new Set(ids).size);
for (const c of d.chapters) console.log(c.id, c.title, c.scenes.length, 'scenes');