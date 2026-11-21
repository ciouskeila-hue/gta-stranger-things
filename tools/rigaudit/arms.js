// Sanity numbers for two rig.gd assignments, using shipped rest data.
// (1) The spine/neck/head chain is aimed with _aim(), which pins the bone's
//     ORIGIN to the supplied point. The supplied points are built from the REST
//     origins plus small offsets; the leg drop is up to ~0.10 m. Quantify the
//     gap the neck/head keep (they get -drop*0.85 and -drop*0.8 while the spine
//     base gets -drop): the head ends up 1.5-2 cm higher than the spine chain
//     expects, i.e. the neck stretches.
// (2) _place_arm's reach: hang target = shoulder + (0, -len*0.93, sway).
//     Check it against the arm's real length.
const fs = require('fs');
function readGLB(p){const b=fs.readFileSync(p);let o=12,j=null;while(o<b.length){const l=b.readUInt32LE(o),t=b.readUInt32LE(o+4);const d=b.subarray(o+8,o+8+l);if(t===0x4E4F534A)j=JSON.parse(d.toString());o+=8+l+((4-(l%4))%4);}return j;}
function qrot(q,v){const t=[2*(q[1]*v[2]-q[2]*v[1]),2*(q[2]*v[0]-q[0]*v[2]),2*(q[0]*v[1]-q[1]*v[0])];return[v[0]+q[3]*t[0]+q[1]*t[2]-q[2]*t[1],v[1]+q[3]*t[1]+q[2]*t[0]-q[0]*t[2],v[2]+q[3]*t[2]+q[0]*t[1]-q[1]*t[0]];};
function qmul(a,b){return[a[3]*b[0]+a[0]*b[3]+a[1]*b[2]-a[2]*b[1],a[3]*b[1]-a[0]*b[2]+a[1]*b[3]+a[2]*b[0],a[3]*b[2]+a[0]*b[1]-a[1]*b[0]+a[2]*b[3],a[3]*b[3]-a[0]*b[0]-a[1]*b[1]-a[2]*b[2]];};
for(const p of process.argv.slice(2)){
 const j=readGLB(p),nodes=j.nodes,idx={};
 nodes.forEach((n,i)=>{if(n.name)idx[n.name]=i;});
 const parent=new Array(nodes.length).fill(-1);nodes.forEach((n,i)=>(n.children||[]).forEach(c=>parent[c]=i));
 const Q=i=>nodes[i].rotation||[0,0,0,1],T=i=>nodes[i].translation||[0,0,0];
 function G(i){let ch=[];for(let k=i;k>=0;k=parent[k])ch.unshift(k);let pos=[0,0,0],rot=[0,0,0,1];for(const k of ch){const r=qrot(rot,T(k));pos=[pos[0]+r[0],pos[1]+r[1],pos[2]+r[2]];rot=qmul(rot,Q(k));}return{pos,rot};}
 const P=n=>idx[n]!==undefined?G(idx[n]).pos:null;
 const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],len=a=>Math.hypot(...a);
 const nm=p.split('\\').pop();
 console.log('== '+nm);
 const sh=P('upperarm_l'),el=P('lowerarm_l'),hd=P('hand_l');
 if(sh&&el&&hd){
   const ua=len(sub(el,sh)),la=len(sub(hd,el)),arm=len(sub(hd,sh));
   console.log(`  arm: upperarm=${ua.toFixed(4)} lowerarm=${la.toFixed(4)} straight=${arm.toFixed(4)}`);
   console.log(`  hang target reach = len*0.93 = ${(arm*0.93).toFixed(4)}  (IK limits it to ${(ua+la).toFixed(4)}) -> ${(arm*0.93/(ua+la)*100).toFixed(1)}% extension`);
   console.log(`  hand along = (hd-el).y = ${(hd[1]-el[1]).toFixed(4)}; hang drops shoulder y by ${(arm*0.93).toFixed(3)} from ${sh[1].toFixed(3)} => hand target y=${(sh[1]-arm*0.93).toFixed(3)} vs real rest hand y=${hd[1].toFixed(3)} (delta ${((sh[1]-arm*0.93)-hd[1]).toFixed(3)} m)`);
 }
 const hip=P('hip'),sp1=P('spine_01'),sp3=P('spine_03'),neck=P('neck'),head=P('head');
 if(hip&&sp1&&sp3&&neck&&head){
   console.log(`  spine chain rest: hip y=${hip[1].toFixed(3)} spine_01 y=${sp1[1].toFixed(3)} spine_03 y=${sp3[1].toFixed(3)} neck y=${neck[1].toFixed(3)} head y=${head[1].toFixed(3)}`);
   console.log(`  NOTE _aim('spine_01',...) exists but spine_02 and spine_03 are NEVER aimed: only spine_01 is written.`);
 }
}
