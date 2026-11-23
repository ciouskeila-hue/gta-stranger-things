// tools/ci/prologue-clip.js — 完整通关的同时查穿墙 + 镜头被挡：
//   每帧检查所有角色（含过场里被脚本走位的）身体圆（半径 0.2）有没有进到实体盒子里
//   每个过场镜头开拍时检查机位到看点之间有没有不透明网格挡着（P.blockedShots）
const play = require('./prologue-play.js');
module.exports = async T => {
  const { ev, note } = T;
  await T.waitFor('!!(window.__pro && window.__pro.S && window.__pro.cast)', 240000);
  await ev(`(() => { window.__clip = []; const R = 0.2;
    const chk = () => { const Q = window.__pro; if (!Q || !Q.cast || !Q.S) return;
      for (const [k, a] of Object.entries(Q.cast)) { if (!a.vis || !a.ok || a.tk) continue; const p = a.pos;
        if (k === 'eleven' && Q.seated) continue;
        for (const s of Q.S.solids) { const cx = Math.max(s[0], Math.min(p.x, s[2])), cz = Math.max(s[1], Math.min(p.z, s[3])); const d = Math.hypot(p.x - cx, p.z - cz);
          if (d < R - 0.05) { const last = window.__clip[window.__clip.length - 1]; const rec = { who: k, ph: Q.phase, cine: Q.inCine, pos: [p.x, p.z].map(v => +v.toFixed(2)), box: s.map(v => +v.toFixed(2)), depth: +(R - d).toFixed(2) };
            if (!last || last.who !== k || last.box.join() !== rec.box.join()) window.__clip.push(rec); else { last.n = (last.n || 1) + 1; last.end = rec.pos; last.depth = Math.max(last.depth, rec.depth); } } } } };
    const tick = () => { chk(); requestAnimationFrame(tick); }; requestAnimationFrame(tick); return 1; })()`);
  await play(T);
  const clips = await ev('window.__clip').catch(() => null);
  const blocked = await ev('window.__pro ? window.__pro.blockedShots || [] : (window.__lastBlocked || [])').catch(() => null);
  note({ clips, clipCount: clips ? clips.length : null });
  note({ blockedShots: blocked });
  if (clips && clips.length) note({ bug: `角色穿进实体 ${clips.length} 处`, first: clips[0] });
  if (blocked && blocked.length) note({ bug: `过场镜头被挡 ${blocked.length} 个`, first: blocked[0] });
};
