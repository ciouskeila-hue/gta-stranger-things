// Per-render-frame capture of prologue 00A–00B. One sample per completed P.post.render.
const fs = require('node:fs');
const path = require('node:path');

module.exports = async T => {
  const OUT = path.resolve(process.env.OUT || 'ci-out');
  const K = Math.max(1, +(process.env.SLOW || 2.5));
  const PHASE_TIMEOUT_MS = Math.max(300000, +(process.env.PHASE_TIMEOUT_MS || 1800000));
  const sleep = ms => T.sleep(ms * K);
  fs.mkdirSync(OUT, { recursive: true });

  T.mark('attach per-render-frame probe');
  const ready = await T.waitFor('!!(window.__pro && window.__pro.post && window.__pro.cast && window.__pro.cast.eleven)', 300000);
  if (!ready) throw new Error('序章 post renderer / 演员初始化超时');

  const code = [
    '(() => {',
    ' const P = window.__pro;',
    " if (!P || !P.post || typeof P.post.render !== 'function') return {ok:false,why:'post.render missing'};",
    ' if (window.__PFR) return {ok:false,why:"probe already installed"};',
    ' const V=P.cast.eleven.root.position.constructor, Q=P.cast.eleven.root.quaternion.constructor;',
    ' const round=n=>Number.isFinite(n)?Math.round(n*10000)/10000:null;',
    " const keys=['eleven','brenner','tech','orderly','cleaner'];",
    " const roleKeys=['hips','spine','chest','neck','head','armL','armR','forearmL','forearmR','thighL','thighR','shinL','shinR','footL','footR','toeL','toeR'];",
    ' const refs=Object.create(null), names=Object.create(null);',
    ' const F=window.__PFR={version:1,hook:"window.__pro.post.render after completed post-process render",startedAt:new Date().toISOString(),frames:[],errors:[],stopped:false,meta:{actorKeys:keys,roleKeys,boneNames:names,note:"One row per completed scene render. Bone values: local xyz + local quaternion xyzw; root/roles/camera: world space."}};',
    ' const ensure=(k,a)=>{if(refs[k]||!a||!a.model||!a.model.traverse)return;const bs=[];a.model.traverse(o=>{if(o.isBone)bs.push(o)});refs[k]=bs;names[k]=bs.map(b=>b.name)};',
    ' const v3=o=>[round(o.x),round(o.y),round(o.z)], q4=o=>[round(o.x),round(o.y),round(o.z),round(o.w)];',
    ' let last=performance.now(); F.t0=last;',
    ' const sample=dt=>{',
    '  if(F.stopped||F.frames.length>=30000)return;',
    '  const now=performance.now(), row={i:F.frames.length,t:round((now-F.t0)/1000),wallDt:round((now-last)/1000),dt:round(dt||0),phase:P.phase||"",cp:P.cp||"",cine:!!P.inCine,canMove:!!P.canMove,actors:{}}; last=now;',
    '  try {',
    '   const g=window.__game; if(g&&g.camera)row.camera={p:v3(g.camera.getWorldPosition(new V())),q:q4(g.camera.getWorldQuaternion(new Q()))};',
    '   for(const k of keys){const a=P.cast&&P.cast[k];if(!a)continue;ensure(k,a);',
    '    const m=a.motion, actor={ok:!!a.ok,visible:!!(a.vis&&a.root&&a.root.visible),speed:round(a.speed||0),clip:m&&m.playing||"",overlay:m&&m.overlay||"",overlayWeight:round(m&&m.overlayWeight||0),actionWeight:round(m&&m.weights&&m.weights.action||0),weights:m&&m.weights?[round(m.weights.idle||0),round(m.weights.walk||0),round(m.weights.run||0),round(m.weights.action||0)]:null};',
    '    if(a.root){actor.rootP=v3(a.root.getWorldPosition(new V()));actor.rootQ=q4(a.root.getWorldQuaternion(new Q()));}',
    '    if(a.ok&&a.model&&a.root&&a.root.visible){const vals=[];for(const b of refs[k]||[])vals.push(round(b.position.x),round(b.position.y),round(b.position.z),round(b.quaternion.x),round(b.quaternion.y),round(b.quaternion.z),round(b.quaternion.w));actor.bones=vals;',
    '     const roles={};for(const r of roleKeys){const b=a.bones&&a.bones[r];if(b)roles[r]=v3(b.getWorldPosition(new V()))}actor.roles=roles;',
    '     try{if(P.S&&typeof P.S.groundY==="function"&&actor.rootP){actor.groundY=round(P.S.groundY(actor.rootP[0],actor.rootP[2]));actor.footHeights=["footL","footR"].map(k=>roles[k]?round(roles[k][1]-actor.groundY):null)}}catch(_){}',
    '    } row.actors[k]=actor;',
    '   } F.frames.push(row);',
    '  }catch(e){F.errors.push({at:row.i,message:String(e&&e.stack||e).slice(0,800)})}',
    ' };',
    ' const original=P.post.render;',
    ' P.post.render=function(scene,camera,dt){const result=original.call(this,scene,camera,dt);sample(dt);return result};',
    ' F.stop=()=>{F.stopped=true};',
    ' return {ok:true,hook:F.hook,actors:keys};',
    '})()'
  ].join('\n');
  const hooked = await T.ev(code);
  if (!hooked || !hooked.ok) throw new Error('逐帧探针安装失败：' + JSON.stringify(hooked));
  T.note({ frameProbe: 'installed', hook: hooked.hook, actors: hooked.actors });

  await T.waitFor('!!(window.__pro && window.__pro.phase && window.__pro.phase !== "boot")', 300000);
  await T.lockPointer();
  const waitPhase = (p, ms = PHASE_TIMEOUT_MS) => T.waitFor('!!(window.__pro && window.__pro.phase === ' + JSON.stringify(p) + ')', ms);
  const aimAt = async (x,y,z) => {
    for(let i=0;i<4;i++){
      await T.ev('(() => {const g=window.__game,c=g.camera.position,S=g.state,dx='+x+'-c.x,dy='+y+'-c.y,dz='+z+'-c.z;S.yaw=Math.atan2(-dx,-dz);S.pitch=Math.atan2(dy,Math.hypot(dx,dz));return 1})()');
      await sleep(120);
    }
  };

  T.mark('00A 开场演出（完整播放，不跳过场）');
  await sleep(1200); await T.shot('00A 腕带特写');
  await sleep(2200); await T.shot('00A 焦点移到玻璃后');
  await sleep(2500); await T.shot('00A 抬到齐眼');
  await sleep(2500); await T.shot('00A 布伦纳');
  await sleep(3000); await T.shot('00A 对话');

  const reached00B = await waitPhase('00B');
  T.note({ reached00B, phase: await T.pro() });
  if(reached00B){
    T.mark('00B 推滑块');
    await sleep(1200); await T.shot('00B 坐着看桌面');
    let tries=0;
    while(tries++<6){
      const s=await T.ev('window.__pro?window.__pro.debug():null');
      if(!s||!s.W||s.W.sliderX>0.16)break;
      await aimAt(s.W.sliderX,0.8,0.15);
      const c=await T.ev('window.__pro.debug()');
      T.note({sliderAim:c.tk&&c.tk.cand,yaw:c.yaw,try:tries});
      await T.mouse('mousePressed'); await sleep(500); await T.shot('00B 蓄力');
      await sleep(450); await T.mouse('mouseReleased'); await sleep(250); await T.shot('00B 推出去'); await sleep(1600);
      const after=await T.ev('window.__pro.debug()');
      T.note({sliderTry:tries,sliderX:after.W.sliderX,strain:after.tk.strain});
    }
    await sleep(800); await T.shot('00B 过线');
    const reached00C=await waitPhase('00C',Math.min(300000,PHASE_TIMEOUT_MS));
    T.note({reached00C,phase:await T.pro()});
    if(reached00C){await sleep(1200);await T.shot('00C 开始过场')}
  }else{
    await T.shot('00A 未到达 00B');
  }

  await T.ev('window.__PFR && window.__PFR.stop()');
  T.mark('export per-frame samples');
  const meta=JSON.parse(await T.ev('JSON.stringify({version:window.__PFR.version,hook:window.__PFR.hook,startedAt:window.__PFR.startedAt,count:window.__PFR.frames.length,errors:window.__PFR.errors,meta:window.__PFR.meta})'));
  fs.writeFileSync(path.join(OUT,'prologue-frame-meta.json'),JSON.stringify(meta,null,2));
  const sampleFile=path.join(OUT,'prologue-frame-samples.jsonl');
  fs.writeFileSync(sampleFile,'');
  const chunkSize=20;
  for(let start=0;start<meta.count;start+=chunkSize){
    const end=Math.min(meta.count,start+chunkSize);
    const chunk=JSON.parse(await T.ev('JSON.stringify(window.__PFR.frames.slice('+start+','+end+'))'));
    fs.appendFileSync(sampleFile,chunk.map(x=>JSON.stringify(x)).join('\n')+(chunk.length?'\n':''));
  }

  const rows=fs.readFileSync(sampleFile,'utf8').trim().split('\n').filter(Boolean).map(x=>JSON.parse(x));
  const summary={frames:rows.length,hook:meta.hook,reached00B,phases:{},clipTransitions:[],locomotionTransitions:[],renderGaps:[],boneRotationCandidates:[],footRotationCandidates:[],rootMotionCandidates:[],headChestCandidates:[],footHeightSamples:[],footSinkCandidates:[],footFloatCandidates:[],tPoseCandidates:[],maxBoneStepDeg:null,maxRootStepM:null,maxWallGapSec:0,probeErrors:meta.errors};
  const prev=Object.create(null);
  const qAngle=(a,b)=>{let d=Math.abs(a[0]*b[0]+a[1]*b[1]+a[2]*b[2]+a[3]*b[3]);d=Math.max(-1,Math.min(1,d));return 2*Math.acos(d)*180/Math.PI};
  const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
  for(const f of rows){
    summary.phases[f.phase||'(none)']=(summary.phases[f.phase||'(none)']||0)+1;
    summary.maxWallGapSec=Math.max(summary.maxWallGapSec,f.wallDt||0);
    if(f.wallDt>0.25)summary.renderGaps.push({frame:f.i,t:f.t,gapSec:f.wallDt,phase:f.phase});
    for(const [key,a] of Object.entries(f.actors||{})){
      if(!a.visible)continue;
      const p=prev[key];
      if(p){
        const step=a.rootP&&p.rootP?dist(a.rootP,p.rootP):0;
        summary.maxRootStepM=Math.max(summary.maxRootStepM||0,step);
        if(step>0.25&&summary.rootMotionCandidates.length<100)summary.rootMotionCandidates.push({actor:key,frame:f.i,t:f.t,meters:+step.toFixed(3),dt:f.dt,fromClip:p.clip,toClip:a.clip,phase:f.phase});
        const names=meta.meta.boneNames[key]||[],n=Math.min(names.length,Math.floor((a.bones||[]).length/7),Math.floor((p.bones||[]).length/7));
        for(let i=0;i<n;i++){
          const off=i*7+3,ang=qAngle(a.bones.slice(off,off+4),p.bones.slice(off,off+4));
          if(!summary.maxBoneStepDeg||ang>summary.maxBoneStepDeg.deg)summary.maxBoneStepDeg={deg:+ang.toFixed(2),actor:key,bone:names[i],frame:f.i,t:f.t,dt:f.dt,clip:a.clip};
          if(ang>55&&f.dt<=0.06&&summary.boneRotationCandidates.length<200)summary.boneRotationCandidates.push({actor:key,bone:names[i],frame:f.i,t:f.t,deg:+ang.toFixed(1),dt:f.dt,fromClip:p.clip,toClip:a.clip,phase:f.phase});
        }
        if(p.clip!==a.clip||p.overlay!==a.overlay)summary.clipTransitions.push({actor:key,frame:f.i,t:f.t,from:p.clip,to:a.clip,overlayFrom:p.overlay,overlayTo:a.overlay,phase:f.phase});
        const stateOf=w=>{const x=w||[0,0,0,0],m=Math.max(x[0]||0,x[1]||0,x[2]||0);return m===x[1]?'walk':m===x[2]?'run':'idle'};
        const fromState=stateOf(p.weights),toState=stateOf(a.weights);
        if(fromState!==toState)summary.locomotionTransitions.push({actor:key,frame:f.i,t:f.t,from:fromState,to:toState,weights:a.weights,phase:f.phase});
        const oldBones=meta.meta.boneNames[key]||[];
        for(let i=0;i<Math.min(oldBones.length,Math.floor((a.bones||[]).length/7),Math.floor((p.bones||[]).length/7));i++){const name=oldBones[i],off=i*7+3,ang=qAngle(a.bones.slice(off,off+4),p.bones.slice(off,off+4));if(ang>45&&/foot|toe/i.test(name)&&summary.footRotationCandidates.length<200)summary.footRotationCandidates.push({actor:key,bone:name,frame:f.i,t:f.t,deg:+ang.toFixed(1),gameDt:f.dt,wallDt:f.wallDt,phase:f.phase});}
      }
      const r=a.roles||{};
      if(a.footHeights&&a.footHeights.every(v=>v!==null)){summary.footHeightSamples.push({actor:key,frame:f.i,t:f.t,left:a.footHeights[0],right:a.footHeights[1],speed:a.speed,actionWeight:a.actionWeight,phase:f.phase});if(a.footHeights.some(v=>v<-.07)&&summary.footSinkCandidates.length<100)summary.footSinkCandidates.push({actor:key,frame:f.i,t:f.t,heights:a.footHeights,clip:a.clip,phase:f.phase});if(a.speed<.2&&a.actionWeight<.2&&a.footHeights.every(v=>v>.28)&&summary.footFloatCandidates.length<100)summary.footFloatCandidates.push({actor:key,frame:f.i,t:f.t,heights:a.footHeights,clip:a.clip,phase:f.phase});}
      if(r.armL&&r.armR&&r.forearmL&&r.forearmR){const l=[r.forearmL[0]-r.armL[0],r.forearmL[1]-r.armL[1],r.forearmL[2]-r.armL[2]],rr=[r.forearmR[0]-r.armR[0],r.forearmR[1]-r.armR[1],r.forearmR[2]-r.armR[2]],ll=Math.hypot(...l)||1,rl=Math.hypot(...rr)||1;if(Math.abs(l[1]/ll)<.2&&Math.abs(rr[1]/rl)<.2&&(l[0]*rr[0]+l[1]*rr[1]+l[2]*rr[2])/(ll*rl)<-.8&&summary.tPoseCandidates.length<100)summary.tPoseCandidates.push({actor:key,frame:f.i,t:f.t,clip:a.clip,phase:f.phase});}
      if(r.head&&r.chest){const d=dist(r.head,r.chest),up=d>1e-5?(r.head[1]-r.chest[1])/d:1;if(up<0.25&&summary.headChestCandidates.length<100)summary.headChestCandidates.push({actor:key,frame:f.i,t:f.t,up:+up.toFixed(3),clip:a.clip,phase:f.phase})}
      prev[key]=a;
    }
  }
  summary.maxWallGapSec=+summary.maxWallGapSec.toFixed(3);
  summary.clipTransitionsCount=summary.clipTransitions.length;
  fs.writeFileSync(path.join(OUT,'prologue-frame-summary.json'),JSON.stringify(summary,null,2));
  T.note({frameCapture:{frames:summary.frames,phases:summary.phases,clipTransitions:summary.clipTransitionsCount,locomotionTransitions:summary.locomotionTransitions.length,boneJumpCandidates:summary.boneRotationCandidates.length,footRotationCandidates:summary.footRotationCandidates.length,rootMotionCandidates:summary.rootMotionCandidates.length,headChestCandidates:summary.headChestCandidates.length,footSinkCandidates:summary.footSinkCandidates.length,footFloatCandidates:summary.footFloatCandidates.length,tPoseCandidates:summary.tPoseCandidates.length,maxBoneStepDeg:summary.maxBoneStepDeg,maxRootStepM:summary.maxRootStepM,maxWallGapSec:summary.maxWallGapSec}});
  if(!reached00B)T.note({warning:'本轮未推进到 00B；已导出启动后实际采集到的全部渲染帧。'});
};