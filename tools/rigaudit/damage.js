const fs=require('fs');
function readGLB(p){const b=fs.readFileSync(p);let o=12,j=null,bin=null;while(o<b.length){const l=b.readUInt32LE(o),t=b.readUInt32LE(o+4);const d=b.subarray(o+8,o+8+l);if(t===0x4E4F534A)j=JSON.parse(d.toString());else if(t===0x004E4942)bin=d;o+=8+l+((4-(l%4))%4);}return{j,bin};}
const COMP={5120:[Int8Array,1],5121:[Uint8Array,1],5122:[Int16Array,2],5123:[Uint16Array,2],5125:[Uint32Array,4],5126:[Float32Array,4]};
const NC={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16};
function acc(g,i){const a=g.j.accessors[i],bv=g.j.bufferViews[a.bufferView];const[T,sz]=COMP[a.componentType],n=NC[a.type];const base=(bv.byteOffset||0)+(a.byteOffset||0),st=bv.byteStride||0;const out=[];if(st&&st!==n*sz){for(let k=0;k<a.count;k++){const o=base+k*st,v=[];for(let c=0;c<n;c++)v.push(new T(g.bin.buffer,g.bin.byteOffset+o+c*sz)[0]);out.push(v);}}else{const arr=new T(g.bin.buffer,g.bin.byteOffset+base,a.count*n);for(let k=0;k<a.count;k++)out.push(Array.from(arr.subarray(k*n,k*n+n)));}return out;}
function M(A,B){const C=new Array(16).fill(0);for(let c=0;c<4;c++)for(let r=0;r<4;r++){let s=0;for(let k=0;k<4;k++)s+=A[k*4+r]*B[c*4+k];C[c*4+r]=s;}return C;}
function trs(t,q,s){const[x,y,z,w]=q;const xx=x*x,yy=y*y,zz=z*z,xy=x*y,xz=x*z,yz=y*z,wx=w*x,wy=w*y,wz=w*z;return[(1-2*(yy+zz))*s[0],2*(xy+wz)*s[0],2*(xz-wy)*s[0],0, 2*(xy-wz)*s[1],(1-2*(xx+zz))*s[1],2*(yz+wx)*s[1],0, 2*(xz+wy)*s[2],2*(yz-wx)*s[2],(1-2*(xx+yy))*s[2],0, t[0],t[1],t[2],1];}
function ap(M,v){return[M[0]*v[0]+M[4]*v[1]+M[8]*v[2]+M[12],M[1]*v[0]+M[5]*v[1]+M[9]*v[2]+M[13],M[2]*v[0]+M[6]*v[1]+M[10]*v[2]+M[14]];}
// study: what does dropping rest do to a vertex weighted to bone b?
// skin transform = sum_i w_i * (bone_global_pose_i * IBM_i)
// bone_global_pose_i = global_pose(parent) * (pose_rotation_i as matrix, at bone local translation pos)
// With pose_rotation replaced by identity, local rotation is lost.
function study(p){
 const g=readGLB(p),s=g.j,nodes=s.nodes;
 const idx={};nodes.forEach((n,i)=>{if(n.name)idx[n.name]=i;});
 const parent=new Array(nodes.length).fill(-1);nodes.forEach((n,i)=>(n.children||[]).forEach(c=>parent[c]=i));
 const locRest=i=>trs(nodes[i].translation||[0,0,0],nodes[i].rotation||[0,0,0,1],nodes[i].scale||[1,1,1]);
 const gr=new Array(nodes.length).fill(null);
 function G(i){if(gr[i])return gr[i];gr[i]=parent[i]>=0?M(G(parent[i]),locRest(i)):locRest(i);return gr[i];}
 const mesh=s.meshes[0],pr=mesh.primitives[0];
 const pos=acc(g,pr.attributes.POSITION),W=acc(g,pr.attributes.WEIGHTS_0),J=acc(g,pr.attributes.JOINTS_0);
 const sk=s.skins[0],jn=sk.joints.map(j=>nodes[j].name);
 const ibm=acc(g,sk.inverseBindMatrices);
 function deps(boneName){ // bones whose GLOBAL pose changes if this bone's pose_rotation becomes identity
   const bi=idx[boneName];const set=new Set();
   for(let i=0;i<nodes.length;i++){let k=i,ok=false;while(k>=0){if(k===bi){ok=true;break;}k=parent[k];}if(ok)set.add(i);}
   return set;
 }
 function measure(boneName,overrideQ){
   const bi=idx[boneName];const aff=deps(boneName);
   const gp=new Array(nodes.length).fill(null);
   function GP(i){if(gp[i])return gp[i];
     const p=parent[i];const base=p>=0?GP(p):null;
     let q=nodes[i].rotation||[0,0,0,1];
     if(i===bi)q=overrideQ;
     const t=nodes[i].translation||[0,0,0];
     const L=trs(t,q,nodes[i].scale||[1,1,1]);
     gp[i]=base?M(base,L):L;return gp[i];}
   let maxd=0,sum=0,n=0,worstIdx=-1;
   const out=new Array(pos.length).fill(null);
   for(let k=0;k<pos.length;k++){
     let acc=[0,0,0];
     for(let c=0;c<4;c++){const jj=J[k][c],wt=W[k][c];if(wt<=0)continue;
       // the glTF skin: v' = sum w * (global_pose(joint) * IBM(joint)) * v
       const jnIdx=jj; const boneNode=sk.joints[jnIdx];
       const gm=GP(boneNode); // global pose of joint's node
       const bindM=ibm[jnIdx];
       const m=M(gm,bindM);
       const vv=ap(m,pos[k]);
       acc[0]+=vv[0]*wt;acc[1]+=vv[1]*wt;acc[2]+=vv[2]*wt;}
     out[k]=acc;
     if(!restPos) continue;
     const d=Math.hypot(acc[0]-restPos[k][0],acc[1]-restPos[k][1],acc[2]-restPos[k][2]);
     if(d>maxd){maxd=d;worstIdx=k;}sum+=d;n++;
   }
   return {maxd,mean:sum/n,worstIdx,out};
 }
 let restPos=null;
 { // compute rest positions first with normal poses
   const gp=new Array(nodes.length).fill(null);
   function GP(i){if(gp[i])return gp[i];const p=parent[i];const base=p>=0?GP(p):null;const L=locRest(i);gp[i]=base?M(base,L):L;return gp[i];}
   restPos=pos.map(v=>{let a=[0,0,0];for(let c=0;c<4;c++){const wt=W[0][c];} // placeholder
     a=[0,0,0];for(let c=0;c<4;c++){const jj=J[0][c];} return a;});
   restPos=pos.map((v,k)=>{let a=[0,0,0];for(let c=0;c<4;c++){const wt=W[k][c];if(wt<=0)continue;const boneNode=sk.joints[J[k][c]];const m=M(GP(boneNode),ibm[J[k][c]]);const vv=ap(m,v);a[0]+=vv[0]*wt;a[1]+=vv[1]*wt;a[2]+=vv[2]*wt;}return a;});
 }
 console.log('== '+p);
 // identity override on a digit / jaw
 for(const bn of ['index_01_l','middle_01_l','thumb_01_l','jaw','head']){
   if(idx[bn]===undefined)continue;
   const r=measure(bn,[0,0,0,1]);
   console.log(`  ${bn}: pose_rot=identity -> max vertex displacement ${(r.maxd*100).toFixed(1)} cm, mean ${(r.mean*100).toFixed(2)} cm (worst vertex #${r.worstIdx})`);
 }
}
