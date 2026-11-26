// tests/m15m20/lib.js — B 批（m15–m20）无界面浏览器测试的公共步骤
//   用法：node C:\Users\pc\gta-pro.js <标签> tests/m15m20/<关>.js   （环境变量 URL=http://127.0.0.1:8080/?act1=m15[&from=<检查点>]）
module.exports = T => {
  const { ev, tap, down, up, sleep, shot, waitFor } = T;
  const note = o => { T.res.notes.push(o); console.log('NOTE', JSON.stringify(o).slice(0, 600)); };
  const dbg = () => ev(`(() => { const L = window.__lvl; if (!L) return null; const d = L.debug(); return { ...d, fps: L.fpsNow, inCine: L.inCine, canMove: L.canMove, failing: L.failing, mode: L.mode, obj: L.el.obj.textContent.slice(0, 80), act: d.act }; })()`);
  const boot = async (ms = 150000) => {
    const ok = await waitFor('window.__lvl && window.__lvl.booted === true', ms);
    note({ booted: ok });
    return ok;
  };
  const skip = async (n = 1) => { for (let i = 0; i < n; i++) { await tap('Backspace'); await sleep(250); } };
  // 等可操控（过场里按退格跳过；n 次之后放弃）
  const untilFree = async (ms = 60000, skipIt = true) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      const s = await ev('(() => { const L = window.__lvl; return L ? { c: L.canMove, i: L.inCine, f: L.failing } : null; })()').catch(() => null);
      if (s && s.c && !s.i && !s.f) return true;
      if (s && s.i && skipIt) await tap('Backspace');
      await sleep(300);
    }
    return false;
  };
  const until = async (expr, ms = 30000, skipIt = true) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      if (await ev(expr).catch(() => false)) return true;
      if (skipIt) { const i = await ev('window.__lvl && window.__lvl.inCine').catch(() => false); if (i) await tap('Backspace'); }
      await sleep(250);
    }
    return false;
  };
  // 镜头 / 走路方向对准一个点（state.yaw / pitch）
  const face = (x, z, pitch = null) => ev(`(() => { const L = window.__lvl, p = L.player.pos; L.state.yaw = Math.atan2(-(${x} - p.x), -(${z} - p.z)); ${pitch != null ? `L.state.pitch = ${pitch};` : ''} return 1; })()`);
  const lookAt = (x, y, z) => ev(`(() => { const L = window.__lvl, c = (window.__game && window.__game.camera) || null; const cam = L.player.head ? L.player.head(new L.player.pos.constructor()) : L.player.pos; const dx = ${x} - cam.x, dy = ${y} - cam.y, dz = ${z} - cam.z; L.state.yaw = Math.atan2(-dx, -dz); L.state.pitch = Math.atan2(dy, Math.hypot(dx, dz)); return 1; })()`);
  const pos = () => ev('(() => { const p = window.__lvl.player.pos; return [p.x, p.y, p.z]; })()');
  // 走到 (x, z)（按住 W，每 120 ms 重新对准；run = 按住 Shift）
  const walkTo = async (x, z, r = 0.6, ms = 30000, run = false) => {
    const t0 = Date.now();
    if (run) await down('ShiftLeft');
    await down('KeyW');
    let ok = false, last = null, stuck = 0;
    while (Date.now() - t0 < ms) {
      const p = await pos().catch(() => null); if (!p) { await sleep(120); continue; }
      const d = Math.hypot(p[0] - x, p[2] - z);
      if (d < r) { ok = true; break; }
      const free = await ev('window.__lvl.canMove && !window.__lvl.inCine').catch(() => false);
      if (!free) { await up('KeyW'); await sleep(200); const f2 = await ev('window.__lvl.canMove && !window.__lvl.inCine').catch(() => false); if (!f2) { ok = 'interrupted'; break; } await down('KeyW'); }
      await face(x, z);
      if (last && Math.hypot(p[0] - last[0], p[2] - last[2]) < 0.01) stuck++; else stuck = 0;
      if (stuck > 25) { ok = 'stuck'; break; }
      last = p; await sleep(120);
    }
    await up('KeyW'); if (run) await up('ShiftLeft');
    const p = await pos().catch(() => null);
    note({ walkTo: [x, z], ok, at: p && p.map(v => +v.toFixed(2)) });
    return ok === true;
  };
  const walkPath = async (pts, r = 0.6, run = false) => { for (const [x, z] of pts) if (!(await walkTo(x, z, r, 30000, run))) return false; return true; };
  // 互动：等互动提示出现（含 label 文字）再按 E
  const use = async (label, ms = 6000) => {
    const ok = await waitFor(`(() => { const d = window.__lvl.debug(); return d.act && d.act.includes(${JSON.stringify(label)}); })()`, ms);
    const act = await ev('window.__lvl.debug().act').catch(() => null);
    note({ use: label, seen: ok, act });
    if (ok) { await tap('KeyE'); await sleep(300); }
    return ok;
  };
  const fps = () => ev('(() => { const a = window.__lvl && window.__lvl.fpsLog || []; if (!a.length) return null; const s = a.slice().sort((x, y) => x - y); return { n: a.length, min: s[0], p10: s[Math.floor(s.length * 0.1)], med: s[Math.floor(s.length / 2)], pr: window.__lvl.dynRes && window.__lvl.dynRes.p }; })()');
  const exited = () => ev('!window.__lvl || window.__lvl.active === false');
  const errs = () => T.errs.slice(0);
  return { note, dbg, boot, skip, untilFree, until, face, lookAt, pos, walkTo, walkPath, use, fps, exited, errs, sleep, shot, tap, down, up, ev, waitFor };
};
