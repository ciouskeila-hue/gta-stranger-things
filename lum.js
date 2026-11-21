const {decodePNG}=require('C:/Users/pc/gta-web/png.js');
const fs=require('fs');
const f='C:/Users/pc/gta-web/web/assets/buildings/ByersHouse/Room_00.png';
const {w,h,rgb}=decodePNG(fs.readFileSync(f));
// luminance histogram
const hist=new Array(26).fill(0);
for(let i=0;i<w*h;i++){
  const l=0.299*rgb[i*3]+0.587*rgb[i*3+1]+0.114*rgb[i*3+2];
  hist[Math.min(25,Math.floor(l/10))]++;
}
console.log('lum buckets (x10):');
hist.forEach((n,i)=>{ if(n) console.log(`  ${i*10}-${i*10+9}: ${n} (${(100*n/(w*h)).toFixed(1)}%)`); });
