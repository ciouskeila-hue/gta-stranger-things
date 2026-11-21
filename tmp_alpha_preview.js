// Composite leaf albedo with its alpha mask, downscale to 512, write preview PNG.
const jpeg=require('jpeg-js');const fs=require('fs');
const T=require('./tree_gltf.js');
function loadJPG(p){const j=jpeg.decode(fs.readFileSync(p),{useTArray:true});return {w:j.width,h:j.height,data:Buffer.from(j.data)};}
function resizeRGBA(src,sw,sh,dw,dh){const out=Buffer.alloc(dw*dh*4);const sx=sw/dw,sy=sh/dh;
 for(let y=0;y<dh;y++){const y0=Math.floor(y*sy),y1=Math.min(sh,Math.floor((y+1)*sy));for(let x=0;x<dw;x++){const x0=Math.floor(x*sx),x1=Math.min(sw,Math.floor((x+1)*sx));
  let r=0,g=0,b=0,a=0,n=0;for(let yy=y0;yy<Math.max(y1,y0+1);yy++)for(let xx=x0;xx<Math.max(x1,x0+1);xx++){const i=(yy*sw+xx)*4;r+=src[i];g+=src[i+1];b+=src[i+2];a+=src[i+3];n++;}
  const o=(y*dw+x)*4;out[o]=r/n;out[o+1]=g/n;out[o+2]=b/n;out[o+3]=a/n;}}
 return out;}
const pairs=[['trees_raw/island_tree_01/textures/island_tree_01_leaves_diff_1k.jpg','trees_raw/_alpha/island_tree_01_leaves_alpha_1k.jpg'],['trees_raw/tree_small_02/textures/tree_small_02_leaves_diff_1k.jpg','trees_raw/_alpha/tree_small_02_leaves_alpha_1k.jpg'],['trees_raw/fir_sapling_medium/textures/fir_sapling_medium_twigs_diff_1k.jpg','trees_raw/_alpha/fir_sapling_medium_twigs_alpha_1k.jpg']];
const out=Buffer.alloc(512*3*512*4);
pairs.forEach((pr,k)=>{const alb=loadJPG(pr[0]);const alp=loadJPG(pr[1]);
 const rgba=Buffer.alloc(alb.w*alb.h*4);
 for(let i=0;i<alb.w*alb.h;i++){rgba[i*4]=alb.data[i*4];rgba[i*4+1]=alb.data[i*4+1];rgba[i*4+2]=alb.data[i*4+2];rgba[i*4+3]=alp.data[i*4];}
 const s=resizeRGBA(rgba,alb.w,alb.h,512,512);
 // composite on magenta bg for preview
 const prev=Buffer.alloc(512*512*4);
 for(let i=0;i<512*512;i++){const a=s[i*4+3]/255;prev[i*4]=s[i*4]*a+255*(1-a);prev[i*4+1]=s[i*4+1]*a+0*(1-a);prev[i*4+2]=s[i*4+2]*a+255*(1-a);prev[i*4+3]=255;}
 prev.copy(out,k*512*512*4);
});
fs.writeFileSync('trees_alpha_preview.png',T.encodePNG(1536,512,out));
console.log('ok');
