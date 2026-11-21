import fs from 'fs';
const j = JSON.parse(fs.readFileSync('C:/Users/pc/gta-web/web/data/story.zh.json', 'utf8'));
for (const ch of j.chapters) {
  console.log(`CH${ch.num} ${ch.id} ${ch.title}`);
  for (const sc of ch.scenes) {
    const f = sc.field ? `${sc.field.x},${sc.field.z} r${sc.field.radius}` : 'none';
    console.log(`  ${sc.id.padEnd(14)} auto=${!!sc.auto} chain=${!!sc.chain} room=${sc.stage?.room || '-'} field=${f} lines=${sc.lines.length} next=${sc.outcome?.next || '-'} obj=${sc.outcome?.objective?.kind || '-'}`);
  }
}
