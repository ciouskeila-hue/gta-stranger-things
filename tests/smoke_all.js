// tests/smoke_all.js — 通用冒烟：载入一关（URL ?act1=<id>&from=<cp>），等到可玩，跳过过场直到能操作，截图、测帧率、记报错
module.exports = async T => {
  const ev = e => T.ev(`(() => { try { ${e} } catch (x) { return 'ERR ' + x.message; } })()`);
  const st = () => ev(`const L = window.__lvl; if (!L) return null; return { id: L.id, phase: L.phase, cp: L.cp, canMove: L.canMove, inCine: L.inCine, active: L.active, fps: L.fpsNow, blocked: (L.blockedShots || []).length, fails: L.K ? L.K.fails.length : 0, obj: (document.querySelector('#lvl .obj') || {}).textContent || '', drive: L.camMode === 'custom' && !L.inCine, btn: [...document.querySelectorAll('#lvl button')].filter(b => b.offsetParent).length };`);
  // 关卡里需要玩家做的非走路交互：面板按钮（读记录 / 证物）、按 E、A/D 拧旋钮 —— 测试替玩家点一下，免得误判成"不能操作"
  const clickBtn = () => ev(`const b = [...document.querySelectorAll('#lvl button')].find(b => b.offsetParent); if (b) b.click(); return !!b;`);
  const booted = await T.waitFor(`!!(window.__lvl && window.__lvl.phase && window.__lvl.phase !== 'boot')`, 100000);
  T.note({ booted, s: await st() });
  await T.sleep(1500); await T.shot('boot');
  // 跳过过场：一直按退格，直到能操作（最多 40 秒）
  const t0 = Date.now(); let s = null;
  while (Date.now() - t0 < 40000) {
    s = await st().catch(() => null);
    if (s && !s.inCine && (s.canMove || s.drive)) break;                 // 开车段（m33b 追逐）canMove 本来就是 false，镜头交给车
    if (s && s.inCine) await T.tap('Backspace', 40);
    else if (s && s.btn) await clickBtn();                               // 记录 / 证物面板（m31 调度记录）
    else if (s && /\bE\b/.test(s.obj)) await T.tap('KeyE', 60);         // 按 E 的交互（m18 摘话筒、m20 发话、m31 动手指）
    else if (s && /拧旋钮/.test(s.obj)) { await T.down('KeyD'); await T.sleep(300); await T.up('KeyD'); }   // m27 调白噪
    await T.sleep(400);
  }
  // 能操作 = 不在过场里，且能走路 / 在开车 / 有等玩家做的交互（拧旋钮、按 E 停车等）
  T.note({ playable: !!(s && !s.inCine && (s.canMove || s.drive || s.obj)), s });
  await T.sleep(1200); await T.shot('play');
  // 四处看一看、走两步（测帧率时有动作）
  await T.down('KeyW'); await T.sleep(1200); await T.up('KeyW');
  const fps = await T.ev(`new Promise(r => { let n = 0, t0 = performance.now(), mx = 0, last = t0; const f = t => { n++; mx = Math.max(mx, t - last); last = t; if (t - t0 < 3000) requestAnimationFrame(f); else r({ fps: +(n * 1000 / (t - t0)).toFixed(1), worstMs: +mx.toFixed(1) }); }; requestAnimationFrame(f); })`);
  T.note({ fps, s: await st() });
  await T.shot('walk');
};
