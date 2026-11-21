// Quantify the leg-IK segment-length bug in rig.gd _solve_limbs:
//   shin = |lowerleg - upperleg|   (== thigh, by construction)
// instead of |foot - lowerleg|.
// Simulate exactly what animate() does for the standing case and report
// where the knee goes, where the shin actually ends, and where the foot bone
// is overridden to. Data read from the shipped GLBs, no engine.
const fs = require('fs');
function readGLB(p){const b=fs.readFileSync(p);let o=12,j=null;while(o<b.length){const l=b.readUInt32LE(o),t=b.readUInt32LE(o+4);const d=b.subarray(o+8,o+8+l);if(t===0x4E4F534A)j=JSON.parse(d.toString());o+=8+l+((4-(l%4))%4);}return j;}
function qrot(q,v){const t=[2*(q[1]*v[2]-q[2]*v[1]),2*(q[2]*v[0]-q[0]*v[2]),2*(q[0]*v[1]-q[1]*v[0])];return[v[0]+q[3]*t[0]+q[1]*t[2]-q[2]*t[1],v[1]+q[3]*t[1]+q[2]*t[0]-q[0]*t[2],v[2]+q[3]*t[2]+q[0]*t[1]-q[1]*t[0]];}
function qmul(a,b){return[a[3]*b[0]+a[0]*b[3]+a[1]*b[2]-a[2]*b[1],a[3]*b[1]-a[0]*b[2]+a[1]*b[3]+a[2]*b[0],a[3]*b[2]+a[0]*b[1]-a[1]*b[0]+a[2]*b[3],a[3]*b[3]-a[0]*b[0]-a[1]*b[1]-a[2]*b[2]];}
function inspect(p){
  const j=readGLB(p), nodes=j.nodes, idx={};
  nodes.forEach((n,i)=>{if(n.name)idx[n.name]=i;});
  const parent=new Array(nodes.length).fill(-1);
  nodes.forEach((n,i)=>(n.children||[]).forEach(c=>parent[c]=i));
  const q=i=>nodes[i].rotation||[0,0,0,1], t=i=>nodes[i].translation||[0,0,0];
  function gpos(i){let chain=[];for(let k=i;k>=0;k=parent[k])chain.unshift(k);let pos=[0,0,0],rot=[0,0,0,1];
    for(const k of chain){const r=qrot(rot,t(k));pos=[pos[0]+r[0],pos[1]+r[1],pos[2]+r[2]];rot=qmul(rot,q(k));}return pos;}
  const U=gpos(idx['upperleg_l']), L=gpos(idx['lowerleg_l']), F=gpos(idx['foot_l']);
  const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]], len=a=>Math.hypot(...a);
  const thigh=len(sub(L,U)), shin_real=len(sub(F,L)), leg=len(sub(F,U));
  const shin_code=len(sub(L,U));                 // what rig.gd actually stores
  const rootY=U[1], ankleY=F[1];
  const dy=Math.min(0.6, rootY-ankleY);          // _crouch_for: min(0.6, rest height)
  const CROUCH_WALK=0.13;
  const drop=dy*CROUCH_WALK;
  const root=[U[0],rootY-drop,0], target=[F[0],ankleY,0];
  const to=[target[0]-root[0],target[1]-root[1],target[2]-root[2]], d=len(to);
  const n=[to[0]/d,to[1]/d,to[2]/d];
  const l1=thigh, l2=shin_code;
  const dc=Math.min(Math.max(d,Math.abs(l1-l2)+1e-4), l1+l2-1e-4);
  const cosA=(l1*l1+dc*dc-l2*l2)/(2*l1*dc), a=Math.acos(Math.min(1,Math.max(-1,cosA)));
  // pole = (0,0,1) forward
  const pole=[0,0,1]; let perp=[pole[0]-n[0]*(pole[0]*n[0]+pole[1]*n[1]+pole[2]*n[2]),pole[1]-n[1]*(pole[0]*n[0]+pole[1]*n[1]+pole[2]*n[2]),pole[2]-n[2]*(pole[0]*n[0]+pole[1]*n[1]+pole[2]*n[2])];
  const pl=len(perp), perpN=perp.map(v=>v/pl);
  const knee=[root[0]+(n[0]*Math.cos(a)+perpN[0]*Math.sin(a))*l1, root[1]+(n[1]*Math.cos(a)+perpN[1]*Math.sin(a))*l1, root[2]+(n[2]*Math.cos(a)+perpN[2]*Math.sin(a))*l1];
  const end=[root[0]+n[0]*dc, root[1]+n[1]*dc, root[2]+n[2]*dc];
  // where the shin's real length puts the ankle (shifted by root drop)
  const dir=sub(end,knee), dl=len(dir), dirN=dir.map(v=>v/dl);
  const ankle_real=[knee[0]+dirN[0]*shin_real, knee[1]+dirN[1]*shin_real, knee[2]+dirN[2]*shin_real];
  console.log('== '+p.split('\\').pop());
  console.log(`  thigh=${thigh.toFixed(4)}  shin_real=${shin_real.toFixed(4)}  shin_IN_CODE=${shin_code.toFixed(4)}  (error ${((shin_code-shin_real)*100).toFixed(1)} cm)`);
  console.log(`  leg(root->ankle)=${leg.toFixed(4)}  crouch drop=${drop.toFixed(4)}  knee angle from chain=${(a*180/Math.PI).toFixed(1)} deg`);
  console.log(`  knee at y=${knee[1].toFixed(3)} z=${knee[2].toFixed(3)}  (knee juts ${(knee[2]*100).toFixed(1)} cm forward of the hip line; rest knee z=${L[2].toFixed(3)})`);
  console.log(`  IK 'end' (=foot override origin) y=${end[1].toFixed(3)} z=${end[2].toFixed(3)}`);
  console.log(`  real shin end y=${ankle_real[1].toFixed(3)} z=${ankle_real[2].toFixed(3)}  -> ANKLE GAP ${(len(sub(end,ankle_real))*100).toFixed(1)} cm`);
  // corrected l2
  const l2c=shin_real;
  const cosAc=(l1*l1+d*d-l2c*l2c)/(2*l1*d), ac=Math.acos(Math.min(1,Math.max(-1,cosAc)));
  const kneeC=[root[0]+(n[0]*Math.cos(ac)+perpN[0]*Math.sin(ac))*l1, root[1]+(n[1]*Math.cos(ac)+perpN[1]*Math.sin(ac))*l1, root[2]+(n[2]*Math.cos(ac)+perpN[2]*Math.sin(ac))*l1];
  console.log(`  WITH CORRECT l2: knee angle ${(ac*180/Math.PI).toFixed(1)} deg, knee z=${kneeC[2].toFixed(3)} (${(kneeC[2]*100).toFixed(1)} cm forward), foot gap 0`);
}
for(const p of process.argv.slice(2)) inspect(p);