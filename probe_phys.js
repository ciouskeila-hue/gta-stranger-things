const PORT=9222;
(async()=>{
 const list=await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
 const page=list.find(t=>t.type==='page'&&/127\.0\.0\.1:8080/.test(t.url));
 const ws=new WebSocket(page.webSocketDebuggerUrl);
 await new Promise((res,rej)=>{ws.onopen=res;ws.onerror=rej;});
 let id=0;
 const send=(m,p={})=>new Promise((res,rej)=>{const my=++id;const on=ev=>{const o=JSON.parse(ev.data);if(o.id!==my)return;ws.removeEventListener('message',on);o.error?rej(new Error(JSON.stringify(o.error))):res(o.result);};ws.addEventListener('message',on);ws.send(JSON.stringify({id:my,method:m,params:p}));});
 const expr=async c=>{const r=await send('Runtime.evaluate',{expression:c,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)return {__err:JSON.stringify(r.exceptionDetails).slice(0,700)};return r.result.value;};
 await send('Runtime.enable');
 await send('Emulation.setFocusEmulationEnabled',{enabled:true});
 const out=await expr(`(async()=>{
   const g=window.__game;
   const ph=await import('./physics.js');
   const w=ph.worldRef();
   const bodies=w.bodies? w.bodies.len(): null;
   const names=Object.keys(ph);
   let px=null,pz=null;
   // find the kinematic player body: kinematicPositionBased => translation
   return {ready:ph.isReady(), keys:names, statePos:[+g.state.pos.x.toFixed(2),+g.state.pos.y.toFixed(2),+g.state.pos.z.toFixed(2)], ncolliders:w.colliders.len(), nbodies:w.bodies.len()};
 })()`);
 console.log(JSON.stringify(out,null,1));
 ws.close();process.exit(0);
})().catch(e=>{console.error('FAIL '+e.message);process.exit(1);});
