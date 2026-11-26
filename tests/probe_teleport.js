// tests/probe_teleport.js — 运行时动画审计：过场里的"瞬移"有没有被镜头看到
//   给每个角色的 place() 包一层：瞬移前后角色在不在画面里、挪了多远、当时是不是正好切镜头（同一帧 camera 位置跳变）
//   过场不跳过，正常播放 N 秒（URL 里的关卡），能操作时往前走两步继续推进
//   用法：URL=http://127.0.0.1:8080/?act1=m33d SECS=120 node C:\Users\pc\gta-pro.js tp-m33d tests\probe_teleport.js
module.exports = async T => {
  const ev = e => T.ev(`(() => { try { ${e} } catch (x) { return 'ERR ' + x.message; } })()`);
  // 等关卡真正建好（boot 阶段 window.__lvl 会被替换），再挂钩；挂不上就重试
  await T.waitFor(`!!(window.__lvl && window.__lvl.phase && window.__lvl.phase !== 'boot' && window.__lvl.cast && window.__lvl.cast.length)`, 100000);
  let hook = null;
  for (let i = 0; i < 20 && !(typeof hook === 'string' && hook.startsWith('hooked')); i++) { if (i) await T.sleep(500); hook = await hookOnce(); }
  async function hookOnce() { return ev(`
    const L = window.__lvl; if (L.__tpHook) return 'already';
    window.__tp = []; let camPrev = null, camJump = 0;
    const cam = L.camera || (L.api && L.api.camera) || window.__lvl.cam;
    const tick = () => { const c = (L.camera || cam); if (c) { const p = c.position; if (camPrev && p.distanceTo(camPrev) > 1.0) camJump = performance.now(); camPrev = p.clone(); } window.__tpRaf = requestAnimationFrame(tick); }; tick();
    const inView = (c, pos) => { if (!c || !pos) return null; c.updateMatrixWorld(); const v = pos.clone(); v.y += 1.0; v.project(c); return v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05; };
    let n = 0;
    for (const a of L.cast) {
      if (!a || typeof a.place !== 'function' || a.__tpw) continue;
      const orig = a.place.bind(a); a.__tpw = 1; n++;
      a.place = (...args) => {
        const c = L.camera || cam; const before = a.pos ? a.pos.clone() : null; const vb = inView(c, before);
        const r = orig(...args);
        const after = a.pos ? a.pos.clone() : null; const va = inView(c, after);
        const d = before && after ? before.distanceTo(after) : 0;
        // 等两帧看镜头是否同时切走（切镜头前后的瞬移玩家看不到）
        const t = performance.now();
        requestAnimationFrame(() => requestAnimationFrame(() => {
          const cut = Math.abs(camJump - t) < 120 || camJump > t;
          window.__tp.push({ who: a.name || a.key || '?', phase: L.phase, cine: !!L.inCine, d: +d.toFixed(2), seenBefore: vb, seenAfter: va, cut, t: +L.t.toFixed(1) });
        }));
        return r;
      };
    }
    L.__tpHook = 1; return 'hooked ' + n;`); }
  T.note({ hook });
  const SECS = +(process.env.SECS || 120);
  const t0 = Date.now();
  while (Date.now() - t0 < SECS * 1000) {
    const s = await ev(`const L = window.__lvl; return L ? { phase: L.phase, cine: L.inCine, canMove: L.canMove, obj: (document.querySelector('#lvl .obj') || {}).textContent || '', btn: [...document.querySelectorAll('#lvl button')].filter(b => b.offsetParent).length } : null;`).catch(() => null);
    if (!s) break;
    if (!s.cine) {
      if (s.btn) await ev(`const b = [...document.querySelectorAll('#lvl button')].find(b => b.offsetParent); if (b) b.click(); return 1;`);
      else if (/\bE\b/.test(s.obj)) await T.tap('KeyE', 60);
      else if (s.canMove) { await T.down('KeyW'); await T.sleep(700); await T.up('KeyW'); await T.tap('KeyE', 60); }
    }
    await T.sleep(500);
  }
  const res = await ev(`const a = window.__tp || []; return { total: a.length, moved: a.filter(x => x.d > 0.3).length, visible: a.filter(x => x.d > 0.3 && (x.seenBefore || x.seenAfter) && !x.cut), list: a.filter(x => x.d > 0.3) };`);
  T.note({ res });
  await T.shot('end');
};
