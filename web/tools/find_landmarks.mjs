import fs from 'fs';
const w = JSON.parse(fs.readFileSync('C:/Users/pc/gta-web/web/assets/world/world3d.json', 'utf8'));
console.log('keys', Object.keys(w));
console.log('buildings', w.buildings.length);
console.log('sample', JSON.stringify(w.buildings[0]));
const named = w.buildings.filter(b => /lab|school|library|morgue|bunker|wheeler|hopper|steve|quarry|sewer|gym|arcade|middle|castle|byers/i.test(JSON.stringify(b)));
for (const b of named.slice(0, 60)) console.log(JSON.stringify(b));