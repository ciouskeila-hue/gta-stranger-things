const {decodePNG}=require('C:/Users/pc/gta-web/png.js');
const fs=require('fs');
const f='C:/Users/pc/gta-web/web/assets/buildings/ByersHouse/Room_00.png';
const {w,h,rgb}=decodePNG(fs.readFileSync(f));
const hex=(x,y)=>{const i=(y*w+x)*3;return ('#'+[rgb[i],rgb[i+1],rgb[i+2]].map(v=>v.toString(16).padStart(2,'0')).join(''));};
for(const y of [10,20,30,40]){
  let s='';
  for(let x=0;x<60;x++) s+=hex(x,y).slice(1)+' ';
  console.log('y='+y+': '+s);
}
