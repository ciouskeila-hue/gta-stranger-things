import fs from 'node:fs';
const blocks = JSON.parse(fs.readFileSync('C:/Users/pc/gta-web/web/tools/story_parsed.json', 'utf8'));
const wantCh = new Set([1, 2, 3, 4, 5]);
const want6 = /Eggo005_Collect|UDCreep|Epilogue|Boss|Gate|Eleven|HopperIntro|HawkinsLabNight|MiddleSchoolUD|Sewer|LibraryEntrance|Marissa|Steve/i;
const out = [];
for (const b of blocks) {
  const isMain6 = b.chapter === 6 && want6.test(b.header);
  if (!(wantCh.has(b.chapter) || isMain6 || b.chapter == null)) continue;
  out.push(`\n### ch${b.chapter ?? '-'} | ${b.header} (${b.lines.length})`);
  for (const l of b.lines) out.push(`[${l.speaker}] ${l.text}`);
}
fs.writeFileSync('C:/Users/pc/gta-web/web/tools/main_story.txt', out.join('\n'), 'utf8');
console.log(out.length, 'lines');