// tests/autoplay.js — 通用自动通关（测逻辑有没有卡死的地方，不是测手感）
//   每 250 ms 看一眼关卡状态：过场 → 退格跳过；面板 → 依次点按钮；有互动 → 瞬移到跟前按 E；有任务标记 → 瞬移过去；
//   能用念力 → 对准目标按住左键；在开车 → 按住 W、方向盘对准路线；枪战 → 对准敌人开枪；两短一长 → 按 E 节拍
//   为了把关卡跑完：主角 / 车子锁血（记在 notes 里），失败画面会自动记下原因
//   URL: ?act1=<id>   结束条件：关卡换成下一关（L.id 变了）或 finish；超时 MAX 秒
module.exports = async T => {
  const MAX = +(process.env.AP_MAX || 420) * 1000;
  await T.waitFor(`!!(window.__lvl && window.__lvl.phase && window.__lvl.phase !== 'boot')`, 100000);
  const id0 = await T.ev(`window.__lvl.id`);
  await T.ev(`(() => {
    const AP = window.__AP = { log: [], pressed: {}, stuck: 0, lastKey: '', btnIdx: {}, fails: [] };
    const V3 = (x, y, z) => ({ x, y, z });
    // 有的互动位置是 o => o.copy(...)（要传一个输出向量进去）
    const pos = p => { if (typeof p !== 'function') return p; const L = window.__lvl, C = L && L.player && L.player.pos && L.player.pos.constructor; return p(C ? new C() : undefined); };
    // 失败状态：C 批以后用 L.K.failOn / pending；A、B 批用 L.failing / lastFail
    AP.failReason = L => (L.K && L.K.failOn) ? ((L.K.pending && L.K.pending.reason) || '?') : (L.failing ? ((L.lastFail && L.lastFail.reason) || '?') : null);
    AP.state = () => { const L = window.__lvl; if (!L) return null; return { id: L.id, lt: +(L.t || 0).toFixed(1), phase: L.phase, cp: L.cp, canMove: L.canMove, inCine: L.inCine, active: L.active, obj: (document.querySelector('#lvl .obj') || {}).textContent || '', fail: AP.failReason(L) }; };
    AP.step = () => {
      const L = window.__lvl; if (!L || !L.active) return { a: 'wait' };
      if (!L.api) return { a: 'wait', why: 'no api' };
      const api = L.api, st = api.state, K = L.K, P = L.player;
      const fr = AP.failReason(L);
      if (fr) { if (AP.lastFr !== fr || !AP.inFail) AP.fails.push(fr); AP.lastFr = fr; AP.inFail = true; return { a: 'wait', why: 'fail' }; }
      AP.inFail = false;
      // 锁血
      if (L.__gf) { const G = L.__gf(); if (G) G.hp = 100; }
      if (L.__drv) { const D = L.__drv(); if (D) D.hp = 100; }
      if (L.W && L.W.car && L.W.car.hp != null) L.W.car.hp = 100;
      if (L.W && L.W.hp != null) L.W.hp = 100;
      if (L.inCine) return { a: 'tap', k: 'Backspace' };
      // 核对单（口供册）：逐项勾
      if (L.chkPick && L.el && L.el.ovl && L.el.ovl.style.display === 'flex' && L.el.ovl.querySelector('.chk')) { const rows = [...L.el.ovl.querySelectorAll('.chk div')]; const i = rows.findIndex(d => !d.classList.contains('ok')); if (i >= 0) { L.chkPick(i); return { a: 'chk', i }; } }
      // 地图小游戏：关卡给了正确顺序就直接按顺序点
      if (L.mapSolve && L.el && L.el.ovl && L.el.ovl.style.display === 'flex') { L.mapSolve(); return { a: 'map' }; }
      // 面板
      const ov = L.el && L.el.ovl;
      if (ov && ov.style.display === 'flex') {
        const bs = [...ov.querySelectorAll('button')].filter(b => !b.disabled && b.offsetParent !== null);
        if (bs.length) { const key = ov.querySelector('h3') ? ov.querySelector('h3').textContent : 'p'; const i = (AP.btnIdx[key] = ((AP.btnIdx[key] ?? -1) + 1)) % bs.length; const ok = bs.find(b => b.classList.contains('ok')); (ok && i % 2 ? ok : bs[i]).click(); return { a: 'panel', b: bs[i].textContent.slice(0, 20) }; }
        const its = [...ov.querySelectorAll('.it,[data-k]')]; if (its.length) { its[(AP.btnIdx.it = (AP.btnIdx.it || 0) + 1) % its.length].click(); return { a: 'panel-it' }; }
        return { a: 'wait', why: 'panel' };
      }
      // 两短一长
      if (L.__R && L.__R.on) return { a: 'rhythm' };
      // 驾驶
      const D = L.__drv ? L.__drv() : null;
      if (D && D.on) {
        let tx = null, tz = null;
        const mk = L.__markT && pos(L.__markT); if (mk) { tx = mk.x; tz = mk.z; }
        const W = L.W; if (W && W.ri != null && SPN.route) { const r = SPN.route[W.ri]; if (r) { tx = r[0]; tz = r[1]; } }
        if (tx == null) { tx = D.x + Math.sin(D.yaw) * 30; tz = D.z + Math.cos(D.yaw) * 30; tx = D.x; }
        const want = Math.atan2(tx - D.x, tz - D.z), da = ((want - D.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
        return { a: 'drive', steer: da > 0.08 ? 'KeyA' : da < -0.08 ? 'KeyD' : null, park: Math.hypot(tx - D.x, tz - D.z) < 5 };
      }
      if (L.W && L.W.driving) {   // m28 自己的车
        const C = L.W.car, x0 = 14; const da = Math.atan2(x0 - C.x, -6) ;
        const steer = C.x < x0 - 0.6 ? 'KeyD' : C.x > x0 + 0.6 ? 'KeyA' : null;
        return { a: 'drive', steer, park: !!L.W.park };
      }
      if (!L.canMove) {
        // 锁住移动、等玩家按键的段落：照目标文字里写的键按
        const o = (document.querySelector('#lvl .obj') || {}).textContent || '';
        if (/A [/] D/.test(o)) { AP.adT = (AP.adT || 0) + 1; return { a: 'hold', k: (AP.adT >> 3) % 2 ? 'KeyA' : 'KeyD', ms: 300 }; }
        if (/S 倒车/.test(o)) return { a: 'hold', k: 'KeyS', ms: 600 };
        if (/W 送|W 推|W 前进/.test(o)) { AP.wT = (AP.wT || 0) + 1; return AP.wT % 6 ? { a: 'hold', k: 'KeyW', ms: 700 } : { a: 'tap', k: 'KeyE' }; }
        if (/手电|（F）|按 F/.test(o)) return { a: 'tap', k: 'KeyF' };
        if (/（E）|按 E|E ·|· E/.test(o)) return { a: 'tap', k: 'KeyE' };
        if (/空格|Space/.test(o)) return { a: 'tap', k: 'Space' };
        return { a: 'wait', why: 'locked' };
      }
      // 枪战：对准最近的活着的敌人
      const G = L.__gf ? L.__gf() : null;
      if (G && G.on) { const al = G.alive(); if (al.length) { const e = al[0], h = e.a.pos, c = api.camera.position; st.yaw = Math.atan2(-(h.x - c.x), -(h.z - c.z)); st.pitch = Math.atan2(h.y + 1.2 - c.y, Math.hypot(h.x - c.x, h.z - c.z)); return { a: 'fire' }; } }
      if (L.W && L.W.gun && L.gunTargets) { }
      // 拍照：有没拍的目标 → 走到合适距离、举相机、对准、按快门
      if (L.vfAllowed && L.photoTargets && L.snap) {
        const t = L.photoTargets.find(t => { try { return !t.done && (!t.on || t.on()) && (!t.need || t.need()); } catch (e) { return false; } });
        if (t) {
          const p = typeof t.pos === 'function' ? t.pos(new P.pos.constructor()) : t.pos;
          const want = Math.min((t.maxD || 4) * 0.6, 2.4), d = Math.hypot(p.x - P.pos.x, p.z - P.pos.z);
          if (Math.abs(d - want) > 0.6 && L.mode !== 'vf') { const dx = P.pos.x - p.x, dz = P.pos.z - p.z, l = Math.hypot(dx, dz) || 1; P.place(p.x + dx / l * want, p.z + dz / l * want); return { a: 'tp', why: 'photo' }; }
          if (L.mode !== 'vf') { L.setVF(true); return { a: 'vf' }; }
          const c = api.camera.position; st.yaw = Math.atan2(-(p.x - c.x), -(p.z - c.z)); st.pitch = Math.atan2(p.y - c.y, Math.hypot(p.x - c.x, p.z - c.z));
          AP.snapN = (AP.snapN || 0) + 1;
          if (AP.snapN % 3 === 0) { L.snap(); if (t.done) L.setVF(false); return { a: 'snap', lab: t.label }; }
          return { a: 'aim' };
        } else if (L.mode === 'vf') { L.setVF(false); }
      }
      // 互动（离得最近、能用的）
      const its = L.interact.filter(it => { try { return it.on(); } catch (e) { return false; } });
      if (its.length) {
        let best = null, bd = 1e9; AP.used = AP.used || {};
        for (const it of its) { const p = pos(it.pos); if (!p) continue; const lab0 = typeof it.label === 'function' ? it.label() : it.label; const d = Math.hypot(p.x - P.pos.x, p.z - P.pos.z) + (AP.used[lab0] || 0) * 50; if (d < bd) { bd = d; best = it; } }
        if (best) {
          const p = pos(best.pos), lab = typeof best.label === 'function' ? best.label() : best.label;
          AP.used[lab] = (AP.used[lab] || 0) + 1; bd = Math.hypot(p.x - P.pos.x, p.z - P.pos.z);
          if (bd > 0.9) { const dx = P.pos.x - p.x, dz = P.pos.z - p.z, l = Math.hypot(dx, dz) || 1; P.place(p.x + dx / l * 0.75, p.z + dz / l * 0.75); }
          const c = api.camera.position; st.yaw = Math.atan2(-(p.x - c.x), -(p.z - c.z)); st.pitch = Math.atan2(p.y - c.y, Math.hypot(p.x - c.x, p.z - c.z));
          return { a: 'use', lab };
        }
      }
      // 任务标记 → 瞬移过去
      const mk = L.__markT && pos(L.__markT);
      if (mk) { const d = Math.hypot(mk.x - P.pos.x, mk.z - P.pos.z); if (d > 0.6) { P.place(mk.x - 0.3, mk.z - 0.3); return { a: 'tp', to: [+mk.x.toFixed(1), +mk.z.toFixed(1)] }; } const c = api.camera.position; st.yaw = Math.atan2(-(mk.x - c.x), -(mk.z - c.z)); st.pitch = Math.atan2((mk.y || 0) - c.y, Math.hypot(mk.x - c.x, mk.z - c.z)); return { a: 'aim-mark' }; }
      // 念力
      if (K && K.tk && K.tk.allowed) { const t = K.targets.find(t => !t.person && t.on()); if (t) { const p = t.point(new P.pos.constructor()); const c = api.camera.position; st.yaw = Math.atan2(-(p.x - c.x), -(p.z - c.z)); st.pitch = Math.atan2(p.y - c.y, Math.hypot(p.x - c.x, p.z - c.z)); return { a: 'tk' }; } }
      { const o2 = (document.querySelector('#lvl .obj') || {}).textContent || '';
        if (/按住 ?E/.test(o2)) {   // 按住 E 交东西 / 扶人：走到最近的人跟前，对着他按住
          const others = (L.cast || []).filter(a => a !== P && a.ok !== false && a.vis !== false && a.pos);
          const mk = L.__markT && pos(L.__markT);
          const tgt = mk || (others.length ? others.reduce((b, a) => a.pos.distanceTo(P.pos) < b.pos.distanceTo(P.pos) ? a : b).pos : null);
          if (tgt) { const dx = P.pos.x - tgt.x, dz = P.pos.z - tgt.z, l = Math.hypot(dx, dz) || 1; if (l > 1.0) P.place(tgt.x + dx / l * 0.8, tgt.z + dz / l * 0.8); const c = api.camera.position; st.yaw = Math.atan2(-(tgt.x - c.x), -(tgt.z - c.z)); return { a: 'hold', k: 'KeyE', ms: 2800 }; }
        }
        if (/打开手电|（F）|按 F/.test(o2) && !AP.fDone) { AP.fDone = (AP.fDone || 0) + 1; return { a: 'tap', k: 'KeyF' }; } }
      return { a: 'walk' };
    };
    var SPN = {};
    // 记下脚本自己把主角挪过去的时刻（动画探针据此把这一下归到「通关脚本传送」，不当成游戏里的瞬移）
    { const st0 = AP.step; AP.step = () => { const P = window.__lvl && window.__lvl.player, x = P && P.pos ? P.pos.x : 0, z = P && P.pos ? P.pos.z : 0; const r = st0(); if (P && P.pos && Math.hypot(P.pos.x - x, P.pos.z - z) > 0.05) AP.tpT = performance.now(); return r; }; }
    try { if (window.__lvl.id === 'm33b') SPN.route = [[0, -36], [0, -80], [40, -80], [40, -120], [40, -160], [-40, -160]]; } catch (e) {}
    return 1;
  })()`);
  const t0 = Date.now(); let last = null, same = 0, prevPhase = '', tkHeld = false;
  const notes = [];
  while (Date.now() - t0 < MAX) {
    const s = await T.ev(`window.__AP && window.__AP.state()`).catch(() => null);
    if (!s) { await T.sleep(500); continue; }
    if (s.id !== id0) { notes.push({ t: ((Date.now() - t0) / 1000).toFixed(0), next: s.id }); break; }
    if (!s.active) { notes.push({ t: ((Date.now() - t0) / 1000).toFixed(0), finished: true }); break; }
    if (s.phase !== prevPhase) { notes.push({ t: ((Date.now() - t0) / 1000).toFixed(0), lt: s.lt, phase: s.phase, cp: s.cp, obj: s.obj.slice(0, 60) }); prevPhase = s.phase; same = 0; }
    const r = await T.ev(`window.__AP.step()`).catch(e => ({ a: 'err', e: String(e).slice(0, 120) }));
    const key = JSON.stringify(r) + s.obj;
    if (key === last) same++; else { same = 0; last = key; }
    if (same === 60) notes.push({ t: ((Date.now() - t0) / 1000).toFixed(0), STUCK: r, s });
    if (r.a !== 'tk' && tkHeld) { await T.ev(`window.__lvl.K && window.__lvl.K.tkRelease(false)`).catch(() => {}); tkHeld = false; }
    if (r.a === 'tap') await T.tap(r.k, 40);
    else if (r.a === 'hold') { await T.down(r.k); await T.sleep(r.ms || 300); await T.up(r.k); }
    else if (r.a === 'use') await T.tap('KeyE', 60);
    else if (r.a === 'walk') { await T.down('KeyW'); await T.sleep(500); await T.up('KeyW'); }
    else if (r.a === 'fire') { await T.ev(`(() => { const G = window.__lvl.__gf && window.__lvl.__gf(); if (G) G.fire(); return 1; })()`); }
    else if (r.a === 'tk') {
      // 念力：按住蓄力 → 推的松手推出去（约 1.5 秒），要「撑住」的多撑一会儿再松
      if (!tkHeld) { await T.ev(`window.__lvl.K.tkPress()`); tkHeld = Date.now(); }
      else if (Date.now() - tkHeld > (/撑住|保持|别松/.test(s.obj) ? 4200 : 1500)) { await T.ev(`window.__lvl.K && window.__lvl.K.tkRelease(false)`).catch(() => {}); tkHeld = false; await T.sleep(500); }
      await T.sleep(300);
    }
    else if (r.a === 'rhythm') { for (const ms of [120, 120, 700]) { await T.down('KeyE'); await T.sleep(ms); await T.up('KeyE'); await T.sleep(250); } }
    else if (r.a === 'drive') {
      await T.down('KeyW'); if (r.steer) await T.down(r.steer); await T.sleep(220); if (r.steer) await T.up(r.steer); await T.up('KeyW');
      if (r.park) { await T.down('KeyS'); await T.sleep(900); await T.up('KeyS'); await T.tap('KeyE', 60); }
    }
    else await T.sleep(250);
  }
  const fails = await T.ev(`window.__AP ? window.__AP.fails : []`).catch(() => []);
  notes.push({ end: await T.ev(`window.__AP && window.__AP.state()`).catch(() => null), fails, secs: ((Date.now() - t0) / 1000).toFixed(0) });
  for (const n of notes) T.note(n);
  await T.shot('end');
};
