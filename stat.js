const d=JSON.parse(require('fs').readFileSync('C:/Users/pc/gta-web/web/assets/floorplans.json','utf8'));
let rooms=0,ok=0,err=0,rc=0,wp=0;
for(const l of d) for(const r of l.rooms){ rooms++; if(r.error){err++;continue;} ok++; rc+=r.roomCount; wp+=r.wallPct; }
console.log(`locations=${d.length} rooms=${rooms} parsed=${ok} errors=${err}`);
console.log(`avg rooms/sprite=${(rc/ok).toFixed(2)}  avg wall%=${(wp/ok).toFixed(1)}`);
const top=d.slice().sort((a,b)=>b.rooms.length-a.rooms.length)[0];
console.log('largest location:',top.location,top.rooms.length);
for(const r of top.rooms.slice(0,4)) console.log('  ',r.name, r.error||`${r.w}x${r.h} rooms=${r.roomCount} wall=${r.wallPct}% floor=${r.floorColor}`);
