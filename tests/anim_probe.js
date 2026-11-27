// tests/anim_probe.js — 第一章动画体检：过场照常播（不跳），自动通关推进，期间每 0.1s 采样所有演员骨骼，每 4s 截图
//   检测：脚穿地 / 悬空、滑步（根在动却没在走路动作）、瞬移、骨骼跳帧（单帧旋转突变）、T-pose（双臂水平）、头穿身体反折
//   用法：URL=http://127.0.0.1:8080/?act1=m01 AP_MAX=300 node C:\Users\pc\gta-pro.js an-m01 tests\anim_probe.js
//
//   v2（2026-11-26）：
//   · 按真实采样间隔算速度 / 角速度；主线程卡顿（两次采样 > 0.25 s，截图、编译着色器时常有）的那一拍不判，记 stalls
//   · 脚：量蒙皮网格的鞋底（第一次看到这个人时挑出最低的一圈顶点，之后每拍只算这些顶点），不再量脚踝骨
//     —— 脚踝骨离地 0.1–0.2 m 是正常的（值班副手 claudia 模型脚踝骨 0.17 m、鞋底贴地）
//   · 自动通关脚本自己把主角传送过去（autoplay.js 记 __AP.tpT）→ 归到「通关脚本传送」，不算游戏 bug
//   · 同一拍镜头切了（机位跳 > 0.8 m 或转 > 25°）→ 挪位归到「切镜挪位」、换姿势归到「切镜换姿」（剪辑点上换，观众看不到过程）
//   · 黑场（L.fade 全黑）或关卡已结束时不判
//   · 骨骼跳帧附带当时的动作 / 叠加 / 手势 / 站姿，方便查是哪一层切的
const autoplay = require('./autoplay.js');
module.exports = async T => {
  await T.waitFor(`!!(window.__lvl && window.__lvl.cast)`, 120000);
  await T.ev(`(() => {
    const L = window.__lvl, AN = window.__AN = { issues: [], n: 0, t0: performance.now(), last: performance.now(), prev: new Map(), clips: {}, stalls: 0, faded: 0, cuts: 0, sole: new Map() };
    const add = (k, a, d) => { const t = +((performance.now() - AN.t0) / 1000).toFixed(1); const last = AN.issues.findLast(i => i.k === k && i.who === a.name);
      if (last && t - last.t1 < 0.6) { last.t1 = t; last.n++; last.max = Math.max(last.max, d.v || 0); return; }
      AN.issues.push({ k, who: a.name, t0: t, t1: t, n: 1, max: d.v || 0, phase: L.phase, cine: !!L.inCine, clip: d.clip, info: d.info }); };
    const W = (b, o) => b.getWorldPosition(o);
    const C = L.scene.position.constructor;
    const gY = (x, z, def) => { try { return L.S && L.S.groundY ? L.S.groundY(x, z) : def; } catch (e) { return def; } };
    // 鞋底顶点：在人站着的时候挑一次（每个蒙皮网格里最低 6 cm 以内的顶点，最多 400 个）
    const pickSole = a => {
      const out = [], v = new C(); let lo = 1e9; const all = [];
      a.model.updateMatrixWorld(true);
      a.model.traverse(m => { if (!m.isSkinnedMesh || !m.visible || !m.applyBoneTransform) return; const p = m.geometry.attributes.position;
        for (let i = 0; i < p.count; i += 2) { v.fromBufferAttribute(p, i); m.applyBoneTransform(i, v); v.applyMatrix4(m.matrixWorld); all.push([m, i, v.y]); if (v.y < lo) lo = v.y; } });
      for (const r of all) if (r[2] < lo + 0.06) out.push(r);
      while (out.length > 400) out.splice(Math.floor(Math.random() * out.length), 1);
      return out.length ? out : null;
    };
    const soleLow = (a, def) => { const s = AN.sole.get(a); if (!s) return null; const v = new C(); let lo = 1e9, lx = 0, lz = 0;
      for (const [m, i] of s) { v.fromBufferAttribute(m.geometry.attributes.position, i); m.applyBoneTransform(i, v); v.applyMatrix4(m.matrixWorld); if (v.y < lo) { lo = v.y; lx = v.x; lz = v.z; } }
      return lo - gY(lx, lz, def); };
    const qAng = (a, b) => 2 * Math.acos(Math.min(1, Math.abs(a.dot(b)))) * 57.3;
    // 对白钩子：记下谁在说、说多久；说完按头每秒转过的角度判「说话僵住」（< 3°/s）
    AN.talk = [];
    const say0 = L.say;
    L.say = async function (who, text, extra) {
      const sp = who && L.speakers && L.speakers[String(who).replace(/（.*）/, '')];
      const dur = Math.max(1.4, [...String(text)].length * 0.16) + 0.4 + (extra || 0), t0 = performance.now();
      const S = AN.spk = { a: sp && sp.bones && sp.root && sp.root.visible ? sp : null, t0, t1: t0 + dur * 1000, path: 0, arm: 0, n: 0 };
      try { return await say0.apply(this, arguments); } finally {
        if (S.a && S.n > 15) { const per = S.path / (S.n / 10), arm = S.arm / (S.n / 10) * 100; AN.talk.push([S.a.name, +per.toFixed(1), +arm.toFixed(1)]);
          if (per < 3) add('说话僵住', S.a, { v: +per.toFixed(1), info: String(text).slice(0, 10) });
          else if (arm < 1.5) add('说话时手不动', S.a, { v: +arm.toFixed(1), info: String(text).slice(0, 10) }); }
        if (AN.spk === S) AN.spk = null;
      }
    };
    setInterval(() => { try {
      const now = performance.now(), dt = (now - AN.last) / 1000; AN.last = now; AN.n++;
      if (!L.active) return;
      const stall = dt > 0.25; if (stall) AN.stalls++;
      let faded = false; try { faded = +getComputedStyle(L.el.fade).opacity > 0.97; } catch (e) {} if (faded) AN.faded++;
      const cam = L.api && L.api.camera; let cut = false;
      if (cam) { const cp = cam.position.clone(), cq = cam.quaternion.clone(); if (AN.cam && (cp.distanceTo(AN.cam.p) > 0.8 || qAng(cq, AN.cam.q) > 25)) { cut = true; AN.cuts++; } AN.cam = { p: cp, q: cq }; }
      // 关卡在切镜头那一刻挪人 / 换姿势时，位置可能比镜头早一拍更新（镜头在下一帧才切）：把上一拍记下的同类问题也归到切镜
      if (cut) { const t = (now - AN.t0) / 1000; for (const i of AN.issues) if (t - i.t1 < 0.25 && (i.k === '瞬移' || i.k === '滑步' || i.k === '骨骼跳帧')) i.k = i.k === '骨骼跳帧' ? '切镜换姿' : '切镜挪位'; }
      const apRecent = window.__AP && window.__AP.tpT && now - window.__AP.tpT < 800;
      const all = (L.cast || []).slice(); if (L.player && L.player.actor && !all.includes(L.player.actor)) all.push(L.player.actor);
      for (const a of all) {
        if (!a || !a.root || !a.root.visible || !a.bones) continue;
        if (a.mounted) { AN.prev.delete(a); AN.clips[a.name + ':(bike)'] = (AN.clips[a.name + ':(bike)'] || 0) + 1; continue; }
        let p = a.root; let vis = true; while (p) { if (!p.visible) vis = false; p = p.parent; } if (!vis) continue;
        const B = a.bones, v = () => new C();
        const M = a.motion || {}, pl = M.playing; const clip = (pl && (typeof pl === 'string' ? pl : (pl.id || pl.name || (pl.def && pl.def.id)))) || ((a.speed || 0) > 0.2 ? 'loco' : 'idle');
        AN.clips[a.name + ':' + clip] = (AN.clips[a.name + ':' + clip] || 0) + 1;
        const rp = a.root.getWorldPosition(v()), gy = rp.y - (a.yOff || 0);
        const pv = AN.prev.get(a) || {};
        const qs = {};
        for (const n of ['hips', 'spine', 'chest', 'neck', 'head', 'armL', 'armR', 'forearmL', 'forearmR', 'thighL', 'thighR', 'shinL', 'shinR']) if (B[n]) qs[n] = B[n].quaternion.clone();
        AN.prev.set(a, { rp, qs });
        if (stall || faded || !pv.rp) continue;
        const seated = /sit|seat|lie|kneel|crouch|bed|car|drive|ride|bike|fall|crawl|stand_up|knocked|slump|search|pickup/i.test(clip) || a.sit || a.seated;
        const isP = a === L.player, tpd = isP && apRecent;
        // 脚：蒙皮鞋底
        if (!AN.sole.has(a) && !seated && (a.speed || 0) < 0.1 && a.model) AN.sole.set(a, pickSole(a));
        const lo = soleLow(a, gy);
        if (lo != null) {
          if (lo < -0.04) add('脚穿地', a, { v: -lo, clip });
          else if (lo > 0.06 && !seated && (a.speed || 0) < 2.4 && !(a.motion && a.motion.air) && !tpd) add('双脚悬空', a, { v: lo, clip });
        }
        // 位移（按真实采样间隔）
        const d = Math.hypot(rp.x - pv.rp.x, rp.z - pv.rp.z), sp = d / dt;
        const walking = /walk|run|step|jog|turn|strafe|creep|stride/i.test(clip) || (a.speed > 0.2);
        // 脚底打滑（v3）：不在走路时，贴地的脚（踝骨离地 < 0.14 m）在地上平移 > 0.3 m/s（起身 / 坐下 / 单次动作时人被挪动、脚跟着滑）
        for (const fk of ['footL', 'footR']) {
          const fb = B[fk]; if (!fb) continue;
          const fp = W(fb, v()), fy = fp.y - gY(fp.x, fp.z, gy), pf = pv.feet && pv.feet[fk];
          (AN.prev.get(a).feet || (AN.prev.get(a).feet = {}))[fk] = { p: fp, y: fy };
          if (pf && !walking && !cut && !tpd && fy < 0.14 && pf.y < 0.14 && !/car|drive|ride|bike/i.test(clip)) {
            const fs = Math.hypot(fp.x - pf.p.x, fp.z - pf.p.z) / dt;
            if (fs > (clip === 'idle' ? 0.3 : 0.15)) add('脚底打滑', a, { v: fs, clip, info: fk });
          }
        }
        const where = [pv.rp.x, pv.rp.z, rp.x, rp.z].map(x => +x.toFixed(1)).join(',');
        if (d > 1.0 || (d > 0.035 && !walking && !/car|drive|ride|bike/i.test(clip) && sp > 0.35)) {
          const kind = d > 1.0 ? '瞬移' : '滑步';
          add(tpd ? '通关脚本传送' : cut ? '切镜挪位' : kind, a, { v: d > 1.0 ? d : sp, clip, info: where });
        }
        // 骨骼单帧突变（按 0.1 s 折算的角度）
        for (const n in qs) {
          if (!pv.qs || !pv.qs[n]) continue;
          const ang = qAng(qs[n], pv.qs[n]) * Math.min(1, 0.1 / Math.max(dt, 0.05));
          if (ang > 55) {
            const lf = (M.lifeDebug) || {};
            const rw = M.life && M.life.reachW ? ' reach=' + M.life.reachW('L').toFixed(2) + '/' + M.life.reachW('R').toFixed(2) : '';
            add(tpd ? '通关脚本传送' : cut ? '切镜换姿' : '骨骼跳帧', a, { v: ang, clip, info: n + ' ov=' + (M.overlay || '') + ' g=' + (lf.gesture || '') + ':' + (lf.gW ?? '') + ' st=' + (lf.stance || '') + ':' + (lf.sW ?? '') + rw });
          }
        }
        // T-pose：双上臂接近水平且向外
        if (B.armL && B.armR && B.forearmL && B.forearmR) {
          const al = W(B.forearmL, v()).sub(W(B.armL, v())).normalize(), ar = W(B.forearmR, v()).sub(W(B.armR, v())).normalize();
          if (Math.abs(al.y) < 0.2 && Math.abs(ar.y) < 0.2 && al.dot(ar) < -0.8) add('T-pose', a, { v: 1, clip });
        }
        // 头相对胸：低头超过 75° 或后仰反折
        if (B.head && B.chest) { const h = W(B.head, v()).sub(W(B.chest, v())); const up = h.y / (h.length() || 1); if (up < 0.25) add('头颈反折', a, { v: up, clip }); }
        // 对白（v3）：说话开始 1 s 后，7 m 内看得见的人的脸要朝着说话人（> 40° 记「不看说话人」）；说话人自己记头的活动量
        const SP = AN.spk;
        if (SP && L.inCine && now - SP.t0 > 1000 && now < SP.t1 && M.life && M.life.headDir) {
          const hp = W(B.head, v());
          if (SP.a === a) {
            const hq = B.head.getWorldQuaternion(new (B.head.quaternion.constructor)());
            if (SP.hq) SP.path += qAng(hq, SP.hq); SP.hq = hq; SP.n++;
            if (B.chest) { const rel = ['forearmL', 'forearmR'].map(k => B[k] ? W(B[k], v()).sub(W(B.chest, v())) : null);
              if (SP.rel) rel.forEach((r, i) => { if (r && SP.rel[i]) SP.arm += r.distanceTo(SP.rel[i]); }); SP.rel = rel; }
          } else if (SP.a && SP.a.head && a.ok !== false && rp.distanceTo(SP.a.root.position) < 7) {
            const to = SP.a.head(v()).sub(hp); const hd = M.life.headDir(v());
            const ang = Math.acos(Math.max(-1, Math.min(1, to.normalize().dot(hd.normalize())))) * 57.3;
            if (ang > 40) add('不看说话人', a, { v: ang, clip, info: SP.a.name });
          }
        }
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
  T.note({ anim: await T.ev(`(() => { const A = window.__AN; return { samples: A.n, stalls: A.stalls, faded: A.faded, cuts: A.cuts, err: A.err, soles: [...A.sole].map(([a, s]) => a.name + ':' + (s ? s.length : 0)), clips: A.clips, talk: A.talk, issues: A.issues }; })()`) });
};
