// tools/ci/prologue-play.js — full prologue playthrough with real keyboard / mouse input.
// Camera steering (yaw / pitch) is set the way a mouse would; movement and telekinesis use real key / button events.
// env FROM = intro|trial|corridor|outside|slope   SKIPCINE=1 → Backspace in cutscenes
//     SLOW = time multiplier for every wait (software rendering in CI runs the game slower than real time)
module.exports = async T => {
  const { ev, note, tap, down, up, mouse, mark } = T;
  const K = +(process.env.SLOW || 1);
  const sleep = ms => T.sleep(ms * K);
  const shot = async name => { const n = await T.shot(name); return n; };
  const st = () => ev('window.__pro ? window.__pro.debug() : null');
  mark('boot');
  const ok = await T.waitFor('!!(window.__pro && window.__pro.phase && window.__pro.phase !== "boot")', 240000 * K);
  note({ started: ok });
  if (!ok) { await shot('boot timeout'); return; }
  await T.lockPointer();
  const phaseIs = p => ev(`window.__pro && window.__pro.phase === ${JSON.stringify(p)}`);
  const waitPhase = async (p, ms = 120000) => { const t = Date.now(); while (Date.now() - t < ms * K) { if (await phaseIs(p)) return true; await T.sleep(250); } return false; };
  const aimAt = async (x, y, z) => {
    for (let k = 0; k < 4; k++) {
      await ev(`(() => { const g = window.__game, c = g.camera.position, S = g.state; const dx = ${x} - c.x, dy = ${y} - c.y, dz = ${z} - c.z;
        S.yaw = Math.atan2(-dx, -dz); S.pitch = Math.atan2(dy, Math.hypot(dx, dz)); return 1; })()`);
      await sleep(120);
    }
  };
  const holdLMB = async ms => { await mouse('mousePressed'); await sleep(ms); await mouse('mouseReleased'); };
  const walkTo = async (x, z, { run = false, tol = 0.35, timeout = 30000 } = {}) => {
    await down('KeyW'); if (run) await down('ShiftLeft');
    const t = Date.now(); let res = 'timeout', last = null, stuck = 0;
    while (Date.now() - t < timeout * K) {
      const r = await ev(`(() => { const P = window.__pro, g = window.__game; if (!P || !P.cast) return null; const p = P.cast.eleven.pos, S = g.state; const dx = ${x} - p.x, dz = ${z} - p.z, d = Math.hypot(dx, dz);
        if (P.canMove) { S.yaw = Math.atan2(-dx, -dz); S.pitch = -0.15; } return { d, x: p.x, z: p.z, can: P.canMove, phase: P.phase, sus: P.sus, caught: !!P.caught }; })()`);
      if (!r) { res = 'gone'; break; }
      if (r.d < tol) { res = 'arrived'; break; }
      if (r.caught) { res = 'caught'; break; }
      if (last && Math.hypot(r.x - last.x, r.z - last.z) < 0.01 && r.can) { if (++stuck > 12 * K) { res = 'stuck'; break; } } else stuck = 0;
      last = r; await T.sleep(150);
    }
    if (run) await up('ShiftLeft'); await up('KeyW');
    const p = await ev('window.__pro && window.__pro.cast ? window.__pro.cast.eleven.pos.toArray().map(v => +v.toFixed(2)) : null');
    note({ walk: [x, z], res, pos: p });
    if (res !== 'arrived') { await shot(`walk ${res} → ${x},${z}`); note({ bug: `walkTo ${x},${z} ended "${res}" at ${JSON.stringify(p)}` }); }
    return res;
  };
  const skipCine = async () => { if (process.env.SKIPCINE === '1' && await ev('window.__pro && window.__pro.inCine')) { await tap('Backspace'); await sleep(400); } };
  const from = process.env.FROM || 'intro';

  // ---------------------------------------------------------------- 00A
  if (from === 'intro') {
    mark('00A 开场演出');
    await sleep(1200); await shot('00A 腕带特写');
    await sleep(2200); await shot('00A 焦点移到玻璃后');
    await sleep(2500); await shot('00A 抬到齐眼');
    await sleep(2500); await shot('00A 布伦纳');
    await sleep(3000); await shot('00A 对话');
    await skipCine();
    if (!(await waitPhase('00B', 150000))) { note({ bug: '00B never reached' }); await shot('stuck before 00B'); }
  }
  // ---------------------------------------------------------------- 00B 滑块
  if (from === 'intro' || from === 'trial') {
    mark('00B 推滑块');
    await waitPhase('00B', 30000); await sleep(1200);
    await shot('00B 坐着看桌面');
    let tries = 0;
    while (tries++ < 6) {
      const s = await st(); if (!s || s.W.sliderX > 0.16) break;
      await aimAt(s.W.sliderX, 0.8, 0.15);
      const c = await st(); note({ aim: c.tk.cand, yaw: c.yaw });
      await mouse('mousePressed'); await sleep(500); await shot('00B 蓄力'); await sleep(450); await mouse('mouseReleased');
      await sleep(250); await shot('00B 推出去'); await sleep(1600);
      const a = await st(); note({ try: tries, sliderX: a.W.sliderX, strain: a.tk.strain });
    }
    if (tries > 1) note({ sliderTries: tries - 1 });
    await sleep(800); await shot('00B 过线');
    if (!(await waitPhase('00C', 40000))) { note({ bug: '00C never reached (slider not over the line?)' }); await shot('stuck before 00C'); }
  }
  // ---------------------------------------------------------------- 00C 演出
  if (from === 'intro' || from === 'trial') {
    mark('00C 三声闷响 / 红光');
    for (let i = 0; i < 9; i++) { await sleep(2600); await shot('00C ' + i); if (i === 4) await skipCine(); if (await phaseIs('00D')) break; }
    if (!(await waitPhase('00D', 150000))) { note({ bug: '00D never reached' }); await shot('stuck before 00D'); }
  }
  // ---------------------------------------------------------------- 00D 布车
  if (['intro', 'trial', 'corridor'].includes(from)) {
    mark('00D 布车引开押送员');
    await waitPhase('00D', 20000); await sleep(1500);
    await shot('00D 布柜凹位');
    let n = 0;
    while (n++ < 5 && !(await ev('window.__pro.W.cartHit'))) {
      const s = await st(); await aimAt(13.2, 0.75, s.W.cartZ);
      note({ cart: (await st()).tk.cand });
      await mouse('mousePressed'); await sleep(950); await shot('00D 对准布车 蓄力'); await mouse('mouseReleased');
      await sleep(1200); await shot('00D 布车滚下坡');
      await sleep(2500);
    }
    const ch = await ev('window.__pro.W.cartHit');
    note({ cartHit: ch, cartTries: n - 1, sus: (await st()).sus });
    if (!ch) note({ bug: 'cart never hit after 5 pushes' });
    await sleep(1500); await shot('00D 押送员去看');
    const tw = Date.now(); while (Date.now() - tw < 30000 * K) { const c = await ev('window.__pro.cast.cleaner.pos.z'); if (c < -2) break; await T.sleep(300); }
    await shot('00D 清运员走远');
    await walkTo(11.0, 1.0); await walkTo(13.0, 2.6); await shot('00D 丁字口 · 洗衣标牌');
    await walkTo(13.0, 5.0);
  }
  // ---------------------------------------------------------------- 00E 维修门
  if (['intro', 'trial', 'corridor'].includes(from)) {
    mark('00E 维修门支杆');
    await waitPhase('00E', 15000);
    await walkTo(13.2, 9.2); await shot('00E 维修门在回弹');
    let n = 0;
    while (n++ < 7 && !(await ev('window.__pro.W.strutSeated'))) {
      let s = await st();
      if (s.W.mDoor < 0.4) {
        await aimAt(12.4 + Math.cos(s.W.mDoor) * 0.95, 1.0, 11.25 + Math.sin(s.W.mDoor) * 0.95);
        await holdLMB(800); await sleep(1200); s = await st(); note({ pushedDoor: s.W.mDoor });
      }
      const tw = Date.now(); while (Date.now() - tw < 12000 * K) { s = await st(); if (s.W.mDoor < 1.12 && s.W.mDoor > 1.0) break; if (s.W.mDoor < 0.95) break; await T.sleep(100); }
      const tip = await ev('window.__pro.S.strutTip.getWorldPosition(new window.__game.THREE.Vector3()).toArray()');
      await aimAt(tip[0], tip[1], tip[2]);
      await mouse('mousePressed');
      const th = Date.now(); while (Date.now() - th < 3200 * K) { if (await ev('window.__pro.W.strutSeated')) break; await T.sleep(100); }
      await shot('00E 压支杆'); await mouse('mouseReleased');
      s = await st(); note({ strutTry: n, mDoor: s.W.mDoor, strut: s.W.strut, seated: s.W.seated });
      if (!s.W.seated) await sleep(2400);
    }
    const seated = await ev('window.__pro.W.strutSeated');
    note({ strutSeated: seated, strutTries: n - 1 });
    if (!seated) note({ bug: 'strut never seated after 7 tries' });
    await sleep(500); await shot('00E 支杆入槽');
    await walkTo(13.35, 10.7); await walkTo(13.35, 12.4);
    await sleep(800); await shot('00E 钻出门');
  }
  // ---------------------------------------------------------------- 00F 围栏
  if (['intro', 'trial', 'corridor', 'outside'].includes(from)) {
    mark('00F 室外 · 躲车 · 围栏');
    await waitPhase('00F', 25000); await sleep(1500);
    await shot('00F 室外 · 雨夜');
    await walkTo(9.6, 12.4);
    await shot('00F 垃圾箱后面');
    const tw = Date.now(); let lastShot = 0;
    while (Date.now() - tw < 60000 * K) { const v = await ev('window.__pro.W.van'); if (v.x < 6) break; if (v.x < 30 && !lastShot) { lastShot = 1; await shot('00F 白车车灯扫过'); } await T.sleep(300); }
    note({ van: await ev('[window.__pro.W.van.x, window.__pro.W.van.z]'), sus: (await st()).sus });
    await walkTo(15.0, 20.0); await walkTo(18.0, 27.8);
    await shot('00F 围栏网片');
    let n = 0;
    while (n++ < 5 && !(await ev('window.__pro.W.flapLatched'))) {
      await aimAt(18, 0.5, 30.05);
      await mouse('mousePressed'); const th = Date.now(); while (Date.now() - th < 2600 * K) { if (await ev('window.__pro.W.flapLatched')) break; await T.sleep(100); }
      await shot('00F 顶网片'); await mouse('mouseReleased'); await sleep(900);
    }
    const lat = await ev('window.__pro.W.flapLatched');
    note({ latched: lat, flapTries: n - 1 });
    if (!lat) note({ bug: 'fence flap never latched after 5 tries' });
    await walkTo(18.0, 29.6, { tol: 0.25 });
    for (let i = 0; i < 4; i++) { await sleep(1300); await shot('00F 钻网 ' + i); }
  }
  // ---------------------------------------------------------------- 00G 跑下坡
  if (['intro', 'trial', 'corridor', 'outside', 'slope'].includes(from)) {
    mark('00G 跑下坡 · 涵洞 · 片名');
    if (!(await waitPhase('00G', 40000))) note({ bug: '00G never reached' });
    await sleep(800);
    await shot('00G 网外');
    await walkTo(18.6, 36, { run: true }); await shot('00G 跑下树坡');
    await walkTo(19.5, 43, { run: true });
    await walkTo(20.0, 47.6, { run: true }); await shot('00G 涵洞口');
    await walkTo(20.0, 49.3, { run: true, tol: 0.3 });
    for (let i = 0; i < 6; i++) { await sleep(1500); await shot('end ' + i); }
    mark('片尾 → 第一章');
    const tw = Date.now(); while (Date.now() - tw < 60000 * K) { if (!(await ev('!!window.__pro'))) break; await T.sleep(500); }
    const left = !(await ev('!!window.__pro'));
    if (!left) note({ bug: 'prologue never finished / handed over' });
    await sleep(2500); await shot('序章结束后');
    note({ back: await ev('({ hero: window.__game.actor && window.__game.actor.hero, done: [...window.__game.story.done], tex: window.__game.renderer.info.memory.textures, heapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null })') });
  }
};
