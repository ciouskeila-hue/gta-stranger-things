import fs from 'node:fs';
const txt = fs.readFileSync('C:/Users/pc/apk-work/story/story_clean.txt', 'utf8');
const lines = txt.split(/\r?\n/);
let chapter = null, scene = null;
const blocks = [];
const uniq = new Map();
for (const raw of lines) {
  const l = raw.trim();
  const cm = l.match(/^===== CHAPTER (\d) =====$/);
  if (cm) { chapter = +cm[1]; continue; }
  if (/^--- (.+) ---$/.test(l)) {
    const m = l.match(/^--- (.+) ---$/);
    scene = { header: m[1], chapter, lines: [] };
    blocks.push(scene);
    continue;
  }
  const dm = l.match(/^\[([^\]]+)\]\s+(.*)$/);
  if (dm) {
    const rec = { speaker: dm[1], text: dm[2], chapter, scene: scene ? scene.header : null };
    if (scene) scene.lines.push(rec);
    uniq.set(dm[2], (uniq.get(dm[2]) || 0) + 1);
  }
}
const ch1 = blocks.filter(b => b.chapter === 1);
console.log('blocks', blocks.length, 'unique lines', uniq.size, 'total', blocks.reduce((a,b)=>a+b.lines.length,0));
console.log('ch blocks', [1,2,3,4,5,6].map(c => c + ':' + blocks.filter(b=>b.chapter===c).length).join(' '));
console.log('no chapter blocks', blocks.filter(b=>!b.chapter).length);
fs.writeFileSync('C:/Users/pc/gta-web/web/tools/story_parsed.json', JSON.stringify(blocks, null, 1));
// dump chapter 1-6 line count and unique
for (const c of [1,2,3,4,5,6]) {
  const ls = blocks.filter(b=>b.chapter===c).flatMap(b=>b.lines);
  console.log('ch'+c, ls.length, new Set(ls.map(x=>x.text)).size);
}
