// tests/world_snap.js — 给一个静态页面（禁区图 SVG）拍张图：URL=file:///.../zonemap.svg W=1056 H=1230 node C:\Users\pc\gta-pro.js world-zonemap tests\world_snap.js
module.exports = async T => { await T.sleep(1500); await T.shot('page'); };
