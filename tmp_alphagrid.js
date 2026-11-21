const fs=require('fs'),path=require('path'),zlib=require('zlib');
const {PNG}=require('pngjs');
// crop alpha mask 4x4 grid into cards, closest alpha cutoff test
const f='trees_raw/_alpha/tree_small_02_leaves_alpha_1k.png';
const p=PNG.sync.read(fs.readFileSync(f));
// find alpha as luminance of 16-bit grayscale
function lum(x,y){const i=(y*p.width+x)*4; return p.data[i];}
// find rows/cols with content
let rows=[],cols=[];
for(let y=0;y<p.height;y++){let c=0;for(let x=0;x<p.width;x++) if(lum(x,y)>10)c++; rows.push(c);}
for(let x=0;x<p.width;x++){let c=0;for(let y=0;y<p.height;y++) if(lum(x,y)>10)c++; cols.push(c);}
// report contiguous non-empty bands
function bands(arr,thr){const out=[];let s=-1;for(let i=0;i<arr.length;i++){if(arr[i]>thr){if(s<0)s=i;}else{if(s>=0){out.push([s,i-1]);s=-1;}}}if(s>=0)out.push([s,arr.length-1]);return out;}
const rb=bands(rows,2), cb=bands(cols,2);
console.log('row bands',rb.length,rb.slice(0,20).map(b=>b.join('-')).join(' '));
console.log('col bands',cb.length,cb.slice(0,20).map(b=>b.join('-')).join(' '));
