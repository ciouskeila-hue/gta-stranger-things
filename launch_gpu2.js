const { spawn } = require('child_process');
const EDGE='C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const args=['--remote-debugging-port=9338','--user-data-dir=C:\\Users\\pc\\gta-web\\.gpuporf',
 '--no-first-run','--no-default-browser-check','--window-size=1400,900',
 '--ignore-gpu-blocklist','--enable-gpu-rasterization','--enable-zero-copy',
 '--use-angle=d3d11','--gpu-vendor-id=0x10DE','--gpu-device-id=0x1D13',
 '--disable-gpu-driver-bug-workarounds','--enable-features=Vulkan',
 'http://127.0.0.1:8080/index.html'];
const p=spawn(EDGE,args,{detached:true,stdio:'ignore'}); p.unref();
console.log('launched pid',p.pid);
