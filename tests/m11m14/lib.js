// tests/m11m14/lib.js — A 批（m11–m14）无界面浏览器测试的公共小工具
//   用法：步骤脚本里 const K = require('./lib.js')(T);
module.exports = T => {
  const K = {};
  K.dbg = () => T.ev(`(() => { const L = window.__lvl; if (!L) return null; const d = L.debug(); return { phase: L.phase, cp: L.cp, canMove: L.canMove, inCine: L.inCine, act: d.act, player: d.player, obj: (document.querySelector('#lvl .obj') || {}).textContent, hint: (document.querySelector('#lvl .hint') || {}).textContent, sub: (document.querySelector('#lvl .sub') || {}).textContent, st: d.state }; })()`);
  K.waitLvl = async (ms = 90000) => { const ok = await T.waitFor(`!!(window.__lvl && window.__lvl.warmed && window.__lvl.phase && window.__lvl.phase !== 'boot')`, ms); T.note({ loaded: ok }); return ok; };
  K.until = (expr, ms = 30000) => T.waitFor(expr, ms);
  // 过场：一直按退格直到可操作（或者到 ms）
  K.skip = async (ms = 30000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const s = await T.ev(`(() => { const L = window.__lvl; return L ? { c: L.inCine, m: L.canMove } : null; })()`).catch(() => null); if (s && !s.c) return true; await T.tap('Backspace', 40); await T.sleep(250); } return false; };
  // 翻台词（空格）直到不在过场里
  K.talkThrough = async (ms = 60000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const s = await T.ev(`(() => { const L = window.__lvl; return L ? L.inCine : false; })()`).catch(() => false); if (!s) return true; await T.tap('Space', 40); await T.sleep(400); } return false; };
  K.setYaw = (y, p) => T.ev(`(() => { const s = window.__lvl.api.state; s.yaw = ${y}; ${p != null ? `s.pitch = ${p};` : ''} return 1; })()`);
  K.lookAt = (x, y, z) => T.ev(`(() => { const L = window.__lvl, c = L.api.camera.position, s = L.api.state; const dx = ${x} - c.x, dy = ${y} - c.y, dz = ${z} - c.z; s.yaw = Math.atan2(-dx, -dz); s.pitch = Math.atan2(dy, Math.hypot(dx, dz)); return [s.yaw, s.pitch]; })()`);
  // 走到 (x, z)：每 80 ms 把镜头转向目标，按住 W（可选 Shift 跑）
  K.goTo = async (x, z, tol = 0.45, ms = 25000, run = false) => {
    const t0 = Date.now(); await T.down('KeyW'); if (run) await T.down('ShiftLeft');
    let p = null;
    try {
      while (Date.now() - t0 < ms) {
        p = await T.ev(`(() => { const L = window.__lvl; if (!L || !L.player) return null; const P = L.player.pos; const dx = ${x} - P.x, dz = ${z} - P.z; L.api.state.yaw = Math.atan2(-dx, -dz); return [+P.x.toFixed(2), +P.z.toFixed(2), Math.hypot(dx, dz), L.canMove]; })()`);
        if (!p || p[2] < tol || !p[3]) break;
        await T.sleep(70);
      }
    } finally { await T.up('KeyW'); if (run) await T.up('ShiftLeft'); }
    return p;
  };
  K.path = async (pts, tol = 0.5, run = false) => { let p; for (const [x, z] of pts) { p = await K.goTo(x, z, tol, 25000, run); if (!p || !p[3]) return p; } return p; };
  // 按 E（当前有互动提示时）
  K.use = async (re, ms = 4000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const a = await T.ev(`(() => { const L = window.__lvl; return L ? L.debug().act : null; })()`); if (a && (!re || new RegExp(re).test(a))) { await T.tap('KeyE', 60); await T.sleep(250); return a; } await T.sleep(150); } return null; };
  K.fps = () => T.ev(`new Promise(r => { let n = 0, t0 = performance.now(), mx = 0, last = t0; const f = t => { n++; mx = Math.max(mx, t - last); last = t; if (t - t0 < 4000) requestAnimationFrame(f); else r({ fps: +(n * 1000 / (t - t0)).toFixed(1), worstMs: +mx.toFixed(1), lvlFps: window.__lvl && window.__lvl.fpsNow }); }; requestAnimationFrame(f); })`);
  K.failShown = () => T.ev(`(() => { const e = document.querySelector('#lvl .mf'); return e ? { op: getComputedStyle(e).opacity, t: e.textContent } : null; })()`);
  return K;
};
