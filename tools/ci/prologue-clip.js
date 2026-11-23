// 查穿墙：每帧检查所有角色（含过场里被脚本走位的）身体圆（半径 0.2）有没有进到实体盒子里
module.exports = async T => {
  const { ev, note, mark } = T;
  await T.waitFor('!!(window.__pro && window.__pro.phase === "00A")', 240000);
  await ev(`(() => { const P = window.__pro, S = P.S; window.__clip = []; const R = 0.2;
    const solids = () => S.solids;
    const chk = () => { const Q = window.__pro; if (!Q || !Q.cast) return;
      for (const [k, a] of Object.entries(Q.cast)) { if (!a.vis || !a.ok || a.tk) continue; const p = a.pos;
        for (const s of solids()) { const cx = Math.max(s[0], Math.min(p.x, s[2])), cz = Math.max(s[1], Math.min(p.z, s[3])); const d = Math.hypot(p.x - cx, p.z - cz);
          if (d < R - 0.04) { const last = window.__clip[window.__clip.length - 1]; const rec = { who: k, ph: Q.phase, cine: Q.inCine, pos: [p.x, p.z].map(v => +v.toFixed(2)), box: s.map(v => +v.toFixed(2)), depth: +(R - d).toFixed(2) };
            if (!last || last.who !== k || last.box.join() !== rec.box.join()) window.__clip.push(rec); else { last.n = (last.n || 1) + 1; last.end = rec.pos; last.depth = Math.max(last.depth, rec.depth); } } } } };
    const tick = () => { chk(); requestAnimationFrame(tick); }; requestAnimationFrame(tick); return S.solids.length; })()`);
  // 照剧本走：00B 推滑块，00C 看完（不跳过），到 00D 停
  await T.lockPointer();
  await T.waitFor('window.__pro.phase === "00B"', 150000);
  await T.sleep(1500);
  await ev('window.__pro.W.sliderX = 0.3');
  mark('00C');
  for (let i = 0; i < 40 && !(await ev('window.__pro.phase === "00D"')); i++) {
    await T.sleep(1500);
    const s = await ev('(() => { const P = window.__pro; return P.cast.eleven.pos.toArray().map(v => +v.toFixed(2)); })()');
    if (i % 2 === 0) await T.shot('00C 走位 ' + s.join(','));
  }
  mark('00D');
  await T.sleep(2000);
  const clips = await ev('window.__clip');
  note({ clips });
  note({ alcoveSolids: await ev(`window.__pro.S.solids.filter(s => s[2] > 7.5 && s[0] < 11 && s[3] > 1 && s[1] < 3.5).map(s => s.map(v => +v.toFixed(2)))`) });
};
