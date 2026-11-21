const PORT=9222;
(async()=>{
 const list=await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
 const page=list.find(t=>t.type==='page'&&/127\.0\.0\.1:8080/.test(t.url));
 const ws=new WebSocket(page.webSocketDebuggerUrl);
 await new Promise((res,rej)=>{ws.onopen=res;ws.onerror=rej;});
 let id=0;
 const send=(m,p={})=>new Promise((res,rej)=>{const my=++id;const on=ev=>{const o=JSON.parse(ev.data);if(o.id!==my)return;ws.removeEventListener('message',on);o.error?rej(new Error(JSON.stringify(o.error))):res(o.result);};ws.addEventListener('message',on);ws.send(JSON.stringify({id:my,method:m,params:p}));});
 const expr=async c=>{const r=await send('Runtime.evaluate',{expression:c,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)return {__err:JSON.stringify(r.exceptionDetails).slice(0,800)};return r.result.value;};
 await send('Runtime.enable');
 const out=await expr(`(()=>{
   const c=document.createElement('canvas');
   const gl=c.getContext('webgl2')||c.getContext('webgl');
   const dbg=gl.getExtension('WEBGL_debug_renderer_info');
   const g=window.__game;
   const info=g&&g.renderer?g.renderer.info:null;
   return {
     vendor: dbg? gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL):'?',
     renderer: dbg? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL):'?',
     drawCalls: info?info.render.calls:null,
     triangles: info?info.render.triangles:null,
     geometries: info?info.memory.geometries:null,
     textures: info?info.memory.textures:null,
     gpuTier: navigator.gpu? 'webgpu-has':'no-webgpu',
   };
 })()`);
 console.log(JSON.stringify(out,null,1));
 ws.close();process.exit(0);
})().catch(e=>{console.error('FAIL '+e.message);process.exit(1);});
