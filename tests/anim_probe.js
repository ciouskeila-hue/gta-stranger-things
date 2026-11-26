// tests/anim_probe.js — 第一章动画体检：过场照常播（不跳），自动通关推进，期间每 0.1s 采样所有演员骨骼，每 4s 截图
//   检测：脚穿地 / 悬空、滑步（根在动却没在走路动作）、瞬移、骨骼跳帧（单帧旋转突变）、T-pose（双臂水平）、头穿身体反折
//   用法：URL=http://127.0.0.1:8080/?act1=m01 AP_MAX=300 node C:\Users\pc\gta-pro.js an-m01 tests\anim_probe.js
const autoplay = require('./autoplay.js');
module.exports = async T => {
  await T.waitFor(`!!(window.__lvl && window.__lvl.cast)`, 120000);
  await T.ev(`(() => {
    const L = window.__lvl, AN = window.__AN = { issues: [], n: 0, t0: performance.now(), prev: new Map(), clips: {} };
    const add = (k, a, d) => { const t = +((performance.now() - AN.t0) / 1000).toFixed(1); const last = AN.issues.findLast(i => i.k === k && i.who === a.name);
      if (last && t - last.t1 < 0.6) { last.t1 = t; last.n++; last.max = Math.max(last.max, d.v || 0); return; }
      AN.issues.push({ k, who: a.name, t0: t, t1: t, n: 1, max: d.v || 0, phase: L.phase, cine: !!L.inCine, clip: d.clip, info: d.info }); };
    const W = (b, o) => b.getWorldPosition(o);
    setInterval(() => { try {
      AN.n++;
      const all = (L.cast || []).slice(); if (L.player && L.player.actor && !all.includes(L.player.actor)) all.push(L.player.actor);
      for (const a of all) {
        if (!a || !a.root || !a.root.visible || !a.bones) continue;
        if (a.mounted) { AN.prev.delete(a); AN.clips[a.name + ':(bike)'] = (AN.clips[a.name + ':(bike)'] || 0) + 1; continue; }
        if (!AN.mkeys && a.motion) AN.mkeys = Object.keys(a.motion).filter(k => typeof a.motion[k] !== 'function').slice(0, 60);
        let p = a.root; let vis = true; while (p) { if (!p.visible) vis = false; p = p.parent; } if (!vis) continue;
        const B = a.bones, C = a.root.position.constructor, v = () => new C();
        const M = a.motion || {}, pl = M.playing; const clip = (pl && (pl.id || pl.name || (pl.def && pl.def.id))) || M.cur || M.state || M.mode || ((a.speed || M.speed) > 0.2 ? 'loco' : 'idle');
        AN.clips[a.name + ':' + clip] = (AN.clips[a.name + ':' + clip] || 0) + 1;
        const rp = a.root.getWorldPosition(v()), gy = rp.y - (a.yOff || 0);
        const pv = AN.prev.get(a) || {};
        // 脚
        if (B.footL && B.footR) {
          const fl = W(B.footL, v()).y - gy, fr = W(B.footR, v()).y - gy, lo = Math.min(fl, fr);
          const seated = /sit|seat|lie|kneel|crouch|bed|car|drive|ride|bike|fall|crawl/i.test(clip) || a.sit || a.seated;
          if (lo < -0.06) add('脚穿地', a, { v: -lo, clip });
          else if (lo > 0.16 && !seated && !(a.motion && a.motion.air)) add('双脚悬空', a, { v: lo, clip });
        }
        // 位移
        if (pv.rp) {
          const d = Math.hypot(rp.x - pv.rp.x, rp.z - pv.rp.z) / 0.1;
          const walking = /walk|run|step|jog|turn|strafe|creep|stride/i.test(clip) || (a.motion && a.motion.speed > 0.2) || (a.speed > 0.2);
          if (d > 12) add('瞬移', a, { v: d * 0.1, clip, info: [rp.x, rp.z].map(x => +x.toFixed(1)) });
          else if (d > 0.35 && !walking && !/car|drive|ride|bike/i.test(clip)) add('滑步', a, { v: d, clip });
        }
        // 骨骼单帧突变（四元数夹角）
        const qs = {};
        for (const n of ['hips', 'spine', 'chest', 'neck', 'head', 'armL', 'armR', 'forearmL', 'forearmR', 'thighL', 'thighR', 'shinL', 'shinR']) {
          const b = B[n]; if (!b) continue; qs[n] = b.quaternion.clone();
          if (pv.qs && pv.qs[n]) { const ang = 2 * Math.acos(Math.min(1, Math.abs(qs[n].dot(pv.qs[n])))) * 57.3; if (ang > 55) add('骨骼跳帧', a, { v: ang, clip, info: n }); }
        }
        // T-pose：双上臂接近水平且向外
        if (B.armL && B.armR && B.forearmL && B.forearmR) {
          const al = W(B.forearmL, v()).sub(W(B.armL, v())).normalize(), ar = W(B.forearmR, v()).sub(W(B.armR, v())).normalize();
          if (Math.abs(al.y) < 0.2 && Math.abs(ar.y) < 0.2 && al.dot(ar) < -0.8) add('T-pose', a, { v: 1, clip });
        }
        // 头相对胸：低头超过 75° 或后仰反折
        if (B.head && B.chest) { const h = W(B.head, v()).sub(W(B.chest, v())); const up = h.y / (h.length() || 1); if (up < 0.25) add('头颈反折', a, { v: up, clip }); }
        AN.prev.set(a, { rp, qs });
      }
    } catch (e) { AN.err = e.message; } }, 100);
    return 1;
  })()`);
  // 不跳过场：把自动通关的 Backspace 吞掉；每 4s 截一张
  const tap0 = T.tap.bind(T), sleep0 = T.sleep.bind(T);
  T.tap = (k, ms) => k === 'Backspace' ? sleep0(ms || 40) : tap0(k, ms);
  let last = Date.now(), k = 0;
  T.sleep = async ms => { await sleep0(ms); if (Date.now() - last > 4000 && k < 80) { last = Date.now(); await T.shot(String(++k).padStart(2, '0')).catch(() => {}); } };
  try { await autoplay(T); } catch (e) { T.note({ apErr: String(e).slice(0, 200) }); }
  T.note({ anim: await T.ev(`(() => { const A = window.__AN; return { samples: A.n, err: A.err, mkeys: A.mkeys, clips: A.clips, issues: A.issues }; })()`) });
};
