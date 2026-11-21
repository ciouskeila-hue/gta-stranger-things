const fs=require('fs'),path=require('path');
const file=process.argv[2], matName=process.argv[3];
const g=JSON.parse(fs.readFileSync(file,'utf8'));
const base=path.dirname(file);
const b=fs.readFileSync(path.join(base,g.buffers[0].uri));
const CT={5121:Uint8Array,5123:Uint16Array,5125:Uint32Array,5126:Float32Array};
const NC={SCALAR:1,VEC2:2,VEC3:3,VEC4:4};
function acc(i){const a=g.accessors[i],bv=g.bufferViews[a.bufferView];
  const n=NC[a.type],C=CT[a.componentType],off=(bv.byteOffset||0)+(a.byteOffset||0),st=bv.byteStride||0;
  if(!st) return new C(b.buffer,b.byteOffset+off,a.count*n);
  const o=new C(a.count*n); for(let e=0;e<a.count;e++){const s=new C(b.buffer,b.byteOffset+off+e*st,n); o.set(s,e*n);} return o;}
for(const mesh of g.meshes) for(const p of mesh.primitives){
  const m=g.materials[p.material]; if(m.name!==matName) continue;
  const pos=acc(p.attributes.POSITION), idx=acc(p.indices), uv=acc(p.attributes.TEXCOORD_0);
  const nv=pos.length/3;
  const par=new Uint32Array(nv); for(let i=0;i<nv;i++) par[i]=i;
  function find(x){while(par[x]!==x){par[x]=par[par[x]]; x=par[x];} return x;}
  for(let t=0;t<idx.length;t+=3){const a=find(idx[t]),bb=find(idx[t+1]),c=find(idx[t+2]);
    if(a!==bb)par[bb]=a; if(find(c)!==find(a))par[find(c)]=find(a);}
  // collect first 6 comps with tris
  const groups=new Map();
  for(let t=0;t<idx.length;t+=3){const r=find(idx[t]); let G=groups.get(r); if(!G){G={tris:[],verts:new Set()};groups.set(r,G);} G.tris.push([idx[t],idx[t+1],idx[t+2]]); G.verts.add(idx[t]);G.verts.add(idx[t+1]);G.verts.add(idx[t+2]);}
  let n=0;
  for(const [r,G] of groups){
    if(n++>=4) break;
    const vs=[...G.verts];
    console.log('COMP',r,'tris',G.tris.length,'verts',vs.length);
    for(const v of vs.slice(0,30)) console.log('  v',v,'p',[pos[v*3],pos[v*3+1],pos[v*3+2]].map(x=>+x.toFixed(3)),'uv',[uv[v*2],uv[v*2+1]].map(x=>+x.toFixed(3)));
    // UV bbox
    let u0=1e9,u1=-1e9,v0=1e9,v1=-1e9; for(const v of vs){u0=Math.min(u0,uv[v*2]);u1=Math.max(u1,uv[v*2]);v0=Math.min(v0,uv[v*2+1]);v1=Math.max(v1,uv[v*2+1]);}
    console.log('  uv bbox',[u0,u1,v0,v1].map(x=>+x.toFixed(3)));
  }
  // Global UV range
  let u0=1e9,u1=-1e9,v0=1e9,v1=-1e9; for(let i=0;i<uv.length;i+=2){u0=Math.min(u0,uv[i]);u1=Math.max(u1,uv[i]);v0=Math.min(v0,uv[i+1]);v1=Math.max(v1,uv[i+1]);}
  console.log('GLOBAL uv bbox',[u0,u1,v0,v1].map(x=>+x.toFixed(3)));
}
