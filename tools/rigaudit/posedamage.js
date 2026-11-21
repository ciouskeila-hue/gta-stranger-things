// Quantify the absolute pose_rotation writes in rig.gd _solve_jaw and
// humanoid.gd set_curl, using the shipped GLB rest data. Node only.
//
// Engine fact (godot skeleton_3d.cpp): pose_rotation IS the bone's local
// transform; global = parent_global * pose_rotation. reset_bone_pose sets it
// back to rest.basis. Applying a delta d in the bone's own frame must be
//   pose_rotation = rest_local_quat * d   (post-multiply)
// The code writes d alone.
const fs = require('fs');
function readGLB(p){const b=fs.readFileSync(p);let o=12,j=null;while(o<b.length){const l=b.readUInt32LE(o),t=b.readUInt32LE(o+4);const d=b.subarray(o+8,o+8+l);if(t===0x4E4F534A)j=JSON.parse(d.toString());o+=8+l+((4-(l%4))%4);}return j;}
function qmul(a,b){return[a[3]*b[0]+a[0]*b[3]+a[1]*b[2]-a[2]*b[1],a[3]*b[1]-a[0]*b[2]+a[1]*b[3]+a[2]*b[0],a[3]*b[2]+a[0]*b[1]-a[1]*b[0]+a[2]*b[3],a[3]*b[3]-a[0]*b[0]-a[1]*b[1]-a[2]*b[2]];}
const qinv=q=>[-q[0],-q[1],-q[2],q[3]];
const qrot=(q,v)=>{const t=[2*(q[1]*v[2]-q[2]*v[1]),2*(q[2]*v[0]-q[0]*v[2]),2*(q[0]*v[1]-q[1]*v[0])];return[v[0]+q[3]*t[0]+q[1]*t[2]-q[2]*t[1],v[1]+q[3]*t[1]+q[2]*t[0]-q[0]*t[2],v[2]+q[3]*t[2]+q[0]*t[1]-q[1]*t[0]];};
const ang=q=>2*Math.acos(Math.min(1,Math.abs(q[3])))*180/Math.PI;
const norm=v=>{const l=Math.hypot(...v);return v.map(x=>x/l);};
const add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]], sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]], dist=(a,b)=>Math.hypot(...sub(a,b));

function build(p){
  const j=readGLB(p), nodes=j.nodes, idx={};
  nodes.forEach((n,i)=>{if(n.name)idx[n.name]=i;});
  const parent=new Array(nodes.length).fill(-1);
  nodes.forEach((n,i)=>(n.children||[]).forEach(c=>parent[c]=i));
  const Q=i=>nodes[i].rotation||[0,0,0,1], T=i=>nodes[i].translation||[0,0,0];
  return {j, nodes, idx, parent, Q, T};
}
// global rotation + origin of a bone, using an override map {boneIdx: poseQuat}
function fk(m, over={}){
  const {nodes, idx, parent, Q, T}=m;
  function GP(i){
    const p=parent[i];
    const pRes = p>=0 ? GP(p) : {rot:[0,0,0,1], pos:[0,0,0]};
    const lq = over[i]!==undefined ? over[i] : Q(i);
    const lt = T(i);
    const rp = qrot(pRes.rot, lt);
    return {rot: qmul(pRes.rot, lq), pos: add(pRes.pos, rp)};
  }
  const out={};
  for(const n of Object.keys(idx)) out[n]=GP(idx[n]);
  return out;
}

function jawStudy(path){
  const m=build(path);
  const {idx}=m;
  if(idx['jaw']===undefined){console.log('  (no jaw bone)');return;}
  const jaw_i=idx['jaw'], head_i=idx['head'];
  const rest=fk(m);
  // along[jaw] = (jaw_end.origin - jaw.origin) normalized, in skeleton space
  const closed=norm(sub(rest['jaw_end'].pos, rest['jaw'].pos));
  const G = m.nodes[jaw_i].rotation || [0,0,0,1]; // global rest basis here equals accumulated; use fk rest rot below
  const Gq = rest['jaw'].rot;
  const Ql = m.Q(jaw_i);
  const parentRest = rest[(Object.keys(idx).find(n=>idx[n]===m.parent[jaw_i])||'head')]?.rot || [0,0,0,1];
  console.log(`== ${path.split('\\').pop()}`);
  console.log(`  jaw rest-local rotation ${ang(Ql).toFixed(1)} deg; global rest ${ang(Gq).toFixed(1)} deg; head global rest ${ang(rest['head'].rot).toFixed(1)} deg`);
  console.log(`  closed dir (jaw->chin) = (${closed.map(v=>v.toFixed(3))})`);
  const tipRest = rest['jaw_end'].pos;
  for(const jaw of [0,0.5,1.0]){
    const openDir = norm(add(closed, [0,-1.0*jaw*1.45,0]));
    const q_rig = quatFromTo(closed, openDir);
    const delta = qmul(qmul(qinv(Gq), q_rig), Gq);
    // BUGGY: pose_rotation = delta
    const buggy = fk(m, {[jaw_i]: delta})['jaw_end'].pos;
    // CORRECT: pose_rotation = rest_local * delta
    const fixed = fk(m, {[jaw_i]: qmul(Ql, delta)})['jaw_end'].pos;
    console.log(`  jaw=${jaw.toFixed(1)}  q_rig=${ang(q_rig).toFixed(1)} deg  chin rest=(${tipRest.map(v=>v.toFixed(3))})  BUGGY=(${buggy.map(v=>v.toFixed(3))}) err=${(dist(buggy,tipRest)*100).toFixed(1)}cm  CORRECT=(${fixed.map(v=>v.toFixed(3))}) err=${(dist(fixed,tipRest)*100).toFixed(1)}cm  delta_from_rest=${(dist(buggy,fixed)*100).toFixed(1)}cm`);
  }
}
function quatFromTo(a,b){
  const va=norm(a), vb=norm(b);
  const d=va[0]*vb[0]+va[1]*vb[1]+va[2]*vb[2];
  if(d<-0.999999){ // pick perpendicular
    let p=[1,0,0]; if(Math.abs(va[0])>0.9)p=[0,1,0];
    let ax=[va[1]*p[2]-va[2]*p[1], va[2]*p[0]-va[0]*p[2], va[0]*p[1]-va[1]*p[0]]; ax=norm(ax);
    return [ax[0],ax[1],ax[2],0];
  }
  const c=[va[1]*vb[2]-va[2]*vb[1], va[2]*vb[0]-va[0]*vb[2], va[0]*vb[1]-va[1]*vb[0]];
  const w=1+d, l=Math.hypot(c[0],c[1],c[2],w);
  return [c[0]/l,c[1]/l,c[2]/l,w/l];
}
function fingerStudy(path){
  const m=build(path);
  const {idx}=m;
  const digits=['index','middle','ring','pinky','thumb'];
  const parts=['01','02','03'];
  if(!idx['index_01_l']){console.log('  (no fingers)');return;}
  console.log(`== ${path.split('\\').pop()} fingers, curl=0 (idle / no weapon)`);
  let worst=0, worstN='';
  for(const side of ['l','r']){
    for(const d of digits){
      const chain=parts.map(p=>`${d}_${p}_${side}`).filter(n=>idx[n]!==undefined);
      if(chain.length<2) continue;
      // rest_local quats
      const rest=fk(m);
      const tipRest = rest[chain[chain.length-1]].pos;
      // bones' rest local quats
      const Ql = chain.map(n=>m.Q(idx[n]));
      // approximate the knuckle axis as rig.gd does: index knuckle -> little knuckle, in skeleton space
      // then per-bone local axis, sign +1 (magnitude of displacement does not depend on sign much)
      const a = rest['index_01_'+side].pos, b = rest['pinky_01_'+side].pos;
      const lateral = norm(sub(b,a));
      const overBug={}, overFix={};
      for(let k=0;k<chain.length;k++){
        const rb = rest[chain[k]].rot; // GLOBAL rest basis (rig uses this)
        const axis = norm(qrot(qinv(rb), lateral)); // bone-local axis
        const q0 = [0,0,0,1]; // curl 0
        overBug[idx[chain[k]]] = q0;
        overFix[idx[chain[k]]] = qmul(Ql[k], q0);
      }
      const bug = fk(m, overBug)[chain[chain.length-1]].pos;
      const fix = fk(m, overFix)[chain[chain.length-1]].pos;
      const err = dist(bug, tipRest)*100;
      if(err>worst){worst=err;worstN=`${d}_${side}`;}
      if(d==='thumb'||side==='l'&&d==='index') console.log(`  ${chain.join('->')}  rest-local=${Ql.map(q=>ang(q).toFixed(1)).join(',')}deg  fingertip rest=(${tipRest.map(v=>v.toFixed(3))})  with identity write=(${bug.map(v=>v.toFixed(3))})  displacement=${err.toFixed(1)}cm`);
    }
  }
  console.log(`  worst displaced digit at curl 0: ${worstN} = ${worst.toFixed(1)} cm from its modelled rest position`);
}
for(const p of process.argv.slice(2)){ jawStudy(p); fingerStudy(p); }