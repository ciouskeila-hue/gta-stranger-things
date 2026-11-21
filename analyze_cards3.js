// Analyse foliage structure: segment triangles into cards by shared vertices AND
// overlapping UV rects; report card counts/sizes so the baker can be designed.
const fs=require('fs'),path=require('path');
const file=process.argv[2];
const g=JSON.parse(fs.readFileSync(file,'utf8'));const base=path.dirname(file);
const b=fs.readFileSync(path.join(base,g.buffers[0].uri));
const CT={5121:Uint8Array,5123:Uint16Array,5125:Uint32Array,5126:Float32Array};
const NC={SCALAR:1,VEC2:2,VEC3:3,VEC4:4};
function acc(i){const a=g.accessors[i],bv=g.bufferViews[a.bufferView];const n=NC[a.type],C=CT[a.componentType],off=(bv.byteOffset||0)+(a.byteOffset||0),st=bv.byteStride||0;
 if(!st) return new C(b.buffer,b.byteOffset+off,a.count*n);
 const o=new C(a.count*n);for(let e=0;e<a.count;e++){const s=new C(b.buffer,b.byteOffset+off+e*st,n);o.set(s,e*n);}return o;}

function uvCoord(p, mat){
  // choose uv set + transform for baseColorTexture
  const bc=mat.pbrMetallicRoughness&&mat.pbrMetallicRoughness.baseColorTexture;
  const set=(bc&&bc.texCoord)||0;
  const tf=bc&&bc.extensions&&bc.extensions.KHR_texture_transform;
  return {set, tf};
}

for(const mesh of g.meshes)for(const p of mesh.primitives){
  const mat=g.materials[p.material];
  const pos=acc(p.attributes.POSITION), idx=acc(p.indices);
  const uvAttr='TEXCOORD_'+((uvCoord(mat,mat).set)||0);
  const uv=p.attributes[uvAttr]!==undefined?acc(p.attributes[uvAttr]):null;
  const nv=pos.length/3, nt=idx.length/3;
  // triangle data
  const tU=[]; // uv min/max per tri
  let smooth=0;
  for(let t=0;t<nt;t++){
    let u0=1e9,u1=-1e9,v0=1e9,v1=-1e9;
    for(let k=0;k<3;k++){const v=idx[t*3+k]; if(uv){const u=uv[v*2],vv=uv[v*2+1]; u0=Math.min(u0,u);u1=Math.max(u1,u);v0=Math.min(v0,vv);v1=Math.max(v1,vv);}}
    tU.push([u0,u1,v0,v1]);
  }
  // union-find over triangles: share a vertex OR uv bbox overlap
  const par=new Int32Array(nt);for(let i=0;i<nt;i++)par[i]=i;
  function find(x){while(par[x]!==x){par[x]=par[par[x]];x=par[x];}return x;}
  function uni(a,bb){a=find(a);bb=find(bb);if(a!==bb)par[bb]=a;}
  const vertTri=new Map();
  for(let t=0;t<nt;t++)for(let k=0;k<3;k++){const v=idx[t*3+k];let l=vertTri.get(v);if(!l){l=[];vertTri.set(v,l);}l.push(t);}
  for(const l of vertTri.values())for(let i=1;i<l.length;i++)uni(l[0],l[i]);
  // UV overlap only within same connectivity? No: UV alone tells cells apart. Do UV overlap globally is O(n^2) too big.
  // Instead, split each connected component further by packing triangles into groups whose UV rects mutually overlap (greedy flood fill)
  const roots=new Map();
  for(let t=0;t<nt;t++){const r=find(t);let l=roots.get(r);if(!l){l=[];roots.set(r,l);}l.push(t);}
  // For each component, greedy UV grouping by rect overlap
  let cards=[], multi=0, maxPerComp=0;
  for(const [r,tris] of roots){
    const groups=[];
    for(const t of tris){
      const A=tU[t]; let placed=false;
      for(const grp of groups){
        // overlap with union rect of group
        const B=grp.rect; const pad=0.003;
        if(A[0]<=B[1]+pad&&A[1]>=B[0]-pad&&A[2]<=B[3]+pad&&A[3]>=B[2]-pad){ grp.tris.push(t); grp.rect=[Math.min(B[0],A[0]),Math.max(B[1],A[1]),Math.min(B[2],A[2]),Math.max(B[3],A[3])]; placed=true; break; }
      }
      if(!placed) groups.push({tris:[t],rect:[A[0],A[1],A[2],A[3]]});
    }
    maxPerComp=Math.max(maxPerComp,groups.length);
    if(groups.length>1)multi++;
    for(const grp of groups) cards.push({tris:grp.tris.length,rect:grp.rect});
  }
  // stats
  const triHist=new Map(); for(const c of cards) triHist.set(c.tris,(triHist.get(c.tris)||0)+1);
  console.log('PRIM',mesh.name,'mat',mat.name,'tris',nt,'cards',cards.length,'compsSplitting',multi,'maxPerComp',maxPerComp);
  console.log('   card tri hist',[...triHist.entries()].sort((a,b)=>b[1]-a[1]).slice(0,8).map(e=>e[0]+':'+e[1]).join(' '));
  // card sizes in object units
  let s=0,n=0,mn=1e9,mx=0;
  for(const c of cards){let a=[1e9,1e9,1e9,-1e9,-1e9,-1e9];for(const t of c.tris)for(let k=0;k<3;k++){const v=idx[t*3+k];for(let j=0;j<3;j++){a[j]=Math.min(a[j],pos[v*3+j]);a[j+3]=Math.max(a[j+3],pos[v*3+j]);}}
    const d=Math.max(a[3]-a[0],a[4]-a[1],a[5]-a[2]);s+=d;n++;mn=Math.min(mn,d);mx=Math.max(mx,d);}
  console.log('   card size mean',(s/n).toFixed(4),'min',mn.toFixed(4),'max',mx.toFixed(4));
}
