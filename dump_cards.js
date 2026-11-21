const T=require('./tree_gltf.js');
const src=T.loadSource(process.argv[2],'.');
const prims=T.enumeratePrimitives(src);
const prims2=prims.filter(p=>new RegExp(process.argv[3]).test(p.materialName));
for(const p of prims2){
  const idx=p.indices, pos=p.positions, uv=p.uvs;
  const nv=pos.length/3, nt=idx.length/3;
  const par=new Int32Array(nv); for(let i=0;i<nv;i++)par[i]=i;
  const find=(x)=>{let r=x;while(par[r]!==r)r=par[r];while(par[x]!==r){const n=par[x];par[x]=r;x=n;}return r;};
  for(let t=0;t<nt;t++){const a=find(idx[t*3]),b=find(idx[t*3+1]),c=find(idx[t*3+2]);if(a!==b)par[b]=a;const ra=find(idx[t*3]),rc=find(idx[t*3+2]);if(rc!==ra)par[rc]=ra;}
  const comps=new Map();
  for(let t=0;t<nt;t++){const r=find(idx[t*3]);let l=comps.get(r);if(!l){l=[];comps.set(r,l);}l.push(t);}
  const sizes=[...comps.values()].map(v=>v.length).sort((a,b)=>b-a);
  console.log(p.materialName,'nt',nt,'comps',comps.size,'top sizes',sizes.slice(0,6).join(','), 'median',sizes[sizes.length>>1]);
  const first=[...comps.values()].find(v=>v.length===sizes[0]);
  const root=find(idx[first[0]*3]);
  const vs=new Set();for(const t of first)for(let k=0;k<3;k++)vs.add(idx[t*3+k]);
  console.log(' comp tris',first.length,'verts',vs.size);
  const vlist=[...vs];
  let mn=[1e9,1e9,1e9],mx=[-1e9,-1e9,-1e9],u0=1e9,u1=-1e9,v0=1e9,v1=-1e9;
  for(const v of vlist){for(let k=0;k<3;k++){mn[k]=Math.min(mn[k],pos[v*3+k]);mx[k]=Math.max(mx[k],pos[v*3+k]);}
    u0=Math.min(u0,uv[v*2]);u1=Math.max(u1,uv[v*2]);v0=Math.min(v0,uv[v*2+1]);v1=Math.max(v1,uv[v*2+1]);}
  console.log(' bbox',mn.map(x=>+x.toFixed(3)),mx.map(x=>+x.toFixed(3)),'size',mx.map((x,i)=>+(x-mn[i]).toFixed(3)));
  console.log(' uv',[u0,u1,v0,v1].map(x=>+x.toFixed(3)),'uvSize',[(u1-u0).toFixed(3),(v1-v0).toFixed(3)]);
  // area per card
  let area=0;for(let t=0;t<nt;t++){const a=idx[t*3],b=idx[t*3+1],c=idx[t*3+2];
    const ax=pos[b*3]-pos[a*3],ay=pos[b*3+1]-pos[a*3+1],az=pos[b*3+2]-pos[a*3+2];
    const bx=pos[c*3]-pos[a*3],by=pos[c*3+1]-pos[a*3+1],bz=pos[c*3+2]-pos[a*3+2];
    area+=0.5*Math.hypot(ay*bz-az*by,az*bx-ax*bz,ax*by-ay*bx);}
  console.log(' total area',area.toFixed(2),'area/card',(area/comps.size).toFixed(4));
  // print first component's tris
  for(const t of first.slice(0,12)) console.log('  tri',idx[t*3],idx[t*3+1],idx[t*3+2]);
}
