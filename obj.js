const d=JSON.parse(require('fs').readFileSync('C:/Users/pc/gta-web/web/assets/floorplans.json','utf8'));
const l=d.find(x=>x.location==='ByersHouse');
const r=l.rooms[0];
console.log('palette size', r.palette.length);
console.log('palette', r.palette.slice(0,12).join(' '));
const counts={};
for(const row of r.objects) for(const t of row.split(',')){const v=+t; if(v) counts[v]=(counts[v]||0)+1;}
console.log('object cells by palette index:', JSON.stringify(counts));
