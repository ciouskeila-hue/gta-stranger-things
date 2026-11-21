import fs from 'fs';
const w = JSON.parse(fs.readFileSync('C:/Users/pc/gta-web/web/assets/world/world3d.json', 'utf8'));
console.log('portals', w.portals.length);
for (const p of w.portals.slice(0, 40)) console.log(JSON.stringify(p));
console.log('starts', JSON.stringify(w.starts).slice(0, 400));
console.log('objects sample', JSON.stringify(w.objects.slice(0, 5)));
const objTypes = {};
for (const o of w.objects) objTypes[o.type || o.kind || o.name] = (objTypes[o.type || o.kind || o.name] || 0) + 1;
console.log(objTypes);