import fs from 'node:fs';
const blocks = JSON.parse(fs.readFileSync('C:/Users/pc/gta-web/web/tools/story_parsed.json', 'utf8'));
for (const b of blocks) {
  const first = b.lines[0] ? `[${b.lines[0].speaker}] ${b.lines[0].text.slice(0, 70)}` : '(empty)';
  console.log(`ch${b.chapter ?? '-'} | ${b.header} | ${b.lines.length} | ${first}`);
}