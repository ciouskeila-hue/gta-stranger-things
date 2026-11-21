const fs=require('fs'),path=require('path');
const file=process.argv[2], matName=process.argv[3];
const g=JSON.parse(fs.readFileSync(file,'utf8'));const base=path.dirname(file);
const b=fs.readFileSync(path.join(base,g.buffers[0].uri));
const CT={5121:Uint8Array,5123:Uint16Array,5125:Uint32Array,5126:Float32Array};
const NC={SCALAR:1,VEC2:2,VEC3:3,VEC4:4};
function acc(i){const a=g.accessors[i],bv=g.bufferViews[a.bufferView];const n=NC[a.type],C=CT[a.componentType],off=(bv.byteOffset||0)+(a.byteOffset||0),st=bv.byteStride||0;
 if(!st) return new C(b.buffer,b.byteOffset+off,a.count*n);
 const o=new C(a.count*n);for(let e=0;e<a.count;e++){const s=new C(b.buffer,b.byteOffset+off+e*st,n);o.set(s,e*n);}return o;}
for(const mesh of g.meshes)for(const p of mesh.primitives){const m=g.materials[p.material];if(m.name!==matName)continue;
 const pos=acc(p.attributes.POSITION),idx=acc(p.indices),uv=acc(p.attributes.TEXCOORD_0);
 const nv=pos.length/3;
 const par=new Uint32Array(nv);for(let i=0;i<nv;i++)par[i]=i;
 function find(x){while(par[x]!==x){par[x]=par[par[x]];x=par[x];}return x;}
 for(let t=0;t<idx.length;t+=3){const a=find(idx[t]),bb=find(idx[t+1]),c=find(idx[t+2]);if(a!==bb)par[bb]=a;if(find(c)!==find(a))par[find(c)]=find(a);}
 const comps=new Map();
 for(let t=0;t<idx.length;t+=3){const r=find(idx[t]);let o=comps.get(r);if(!o){o=[];comps.set(r,o);}o.push(t);}
 const sizes=[...comps.values()].map(v=>v.length);
 const bySize=new Map(); for(const s of sizes) bySize.set(s,(bySize.get(s)||0)+1);
 console.log(matName,'comps',sizes.length,'sizes',[...bySize.entries()].sort((a,b)=>b[1]-a[1]).slice(0,8).map(e=>e[0]+':'+e[1]).join(' '));
 // pick a component with 8 tris
 let shown=0;
 for(const [r,tris] of comps){ if(tris.length!==8) continue; if(shown++>1) break;
   const vs=new Set();for(const t of tris){vs.add(idx[t*3]);vs.add(idx[t*3+1]);vs.add(idx[t*3+2]);}
   let mn=[1e9,1e9,1e9],mx=[-1e9,-1e9,-1e9],u0=[1e9,1e9],u1=[-1e9,-1e9];
   for(const v of [...vs]){for(let k=0;k<3;k++){mn[k]=Math.min(mn[k],pos[v*3+k]);mx[k]=Math.max(mx[k],pos[v*3+k]);}u0[0]=Math.min(u0[0],uv[v*2]);u1[0]=Math.max(u1[0],uv[v*2]);u0[1]=Math.min(u0[1],uv[v*2+1]);u1[1]=Math.max(u1[1],uv[v*2+1]);}
   console.log(' C verts',vs.size,'bbox',mn.map(x=>+x.toFixed(4)),mx.map(x=>+x.toFixed(4)),'uv',[...u0,...u1].map(x=>+x.toFixed(3)));
   // planarity: covariance smallest eigenvalue approx by normal spread
   let nsum=[0,0,0]; // use triangle normals
   for(const t of tris){const a=idx[t*3],bb=idx[t*3+1],c=idx[t*3+2];
     const ax=pos[bb*3]-pos[a*3],ay=pos[bb*3+1]-pos[a*3+1],az=pos[bb*3+2]-pos[a*3+2];
     const bx=pos[c*3]-pos[a*3],by=pos[c*3+1]-pos[a*3+1],bz=pos[c*3+2]-pos[a*3+2];
     const nx=ay*bz-az*by,ny=az*bx-ax*bz,nz=ax*by-ay*bx;const l=Math.hypot(nx,ny,nz)||1;nsum[0]+=nx/l;nsum[1]+=ny/l;nsum[2]+=nz/l;}
   console.log('  summed normal len', Math.hypot(...nsum).toFixed(2), 'of', tris.length);
 }
}
