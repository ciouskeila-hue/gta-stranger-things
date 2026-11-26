// tests/cine_cap.js — 过场逐镜头截图：每次 L.shot() 换镜头，等 0.6s 拍一张；同时量所有演员脚底到地面的高度
//   用法：URL=http://127.0.0.1:8080/?act1=m01 AP_MAX=300 node C:\Users\pc\gta-pro.js cc-m01 tests\cine_cap.js
const autoplay = require('./autoplay.js');
module.exports = async T => {
  await T.waitFor(`!!(window.__lvl && window.__lvl.shot && window.__lvl.cast)`, 120000);
  await T.ev(`(() => { const L = window.__lvl; window.__CC = { n: 0, t: 0, log: [] };
    const o = L.shot; L.shot = function (s) { const C = window.__CC; C.n++; C.t = performance.now();
      C.log.push({ i: C.n, phase: L.phase, mm: s.mm, dur: s.dur, sub: (document.querySelector('.sub, #sub, .subtitle') || {}).innerText || '' }); return o.apply(this, arguments); };
    // 脚底测量：蒙皮网格最低点 - 地面
    window.__feet = () => { const out = {}; const all = (L.cast || []).slice();
      for (const a of all) { if (!a.root || !a.root.visible || !a.model || a.mounted) continue;
        const B = a.root.position.constructor; let lo = 1e9;
        a.model.traverse(m => { if (m.isSkinnedMesh && m.visible) { const p = m.geometry.attributes.position, v = new B();
          for (let i = 0; i < p.count; i += 7) { m.getVertexPosition ? m.getVertexPosition(i, v) : v.fromBufferAttribute(p, i); if (m.applyBoneTransform) m.applyBoneTransform(i, v); v.applyMatrix4(m.matrixWorld); if (v.y < lo) lo = v.y; } } });
        const g = a.root.position.y - (a.yOff || 0); out[a.name] = { lo: +(lo - g).toFixed(3), yOff: a.yOff || 0 }; }
      return out; };
    return 1; })()`);
  let seen = 0, shots = 0, feetN = 0, stop = false;
  const sleep0 = T.sleep.bind(T), tap0 = T.tap.bind(T);
  T.tap = (k, ms) => k === 'Backspace' ? sleep0(ms || 40) : tap0(k, ms);
  // 独立轮询（不依赖自动通关什么时候 sleep）：换镜头 0.6s 后拍
  const poll = (async () => { while (!stop) {
    await sleep0(150);
    const s = await T.ev(`({ n: window.__CC.n, age: performance.now() - window.__CC.t, c: window.__lvl.inCine, can: window.__lvl.canMove })`).catch(() => null);
    if (!s) continue;
    if (s.n > seen && s.age > 600 && shots < 70) { seen = s.n; shots++; await T.shot('s' + s.n).catch(() => {}); }
    if (s.can && !s.c && feetN < 3) { feetN++; T.note({ feet: await T.ev(`window.__feet()`).catch(e => String(e)) }); }
  } })();
  try { await autoplay(T); } catch (e) { T.note({ apErr: String(e).slice(0, 200) }); }
  stop = true; await poll;
  T.note({ cc: await T.ev(`window.__CC.log`) });
};
