import fs from 'fs';
const w = JSON.parse(fs.readFileSync('C:/Users/pc/gta-web/web/assets/world/world3d.json', 'utf8'));
const doors = w.objects.filter(o => o.type === 'Door');
console.log('doors', doors.length);
for (const d of doors) console.log(d.screen, JSON.stringify(d.props), 'mx', d.mx, 'my', d.my, 'leadsTo', d.leadsTo);