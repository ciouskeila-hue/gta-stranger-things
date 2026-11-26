// tests/dnd_cu.js — m01 开场 D&D 近景检查：过场照常播（不跳），自动通关推进，到关键时刻临时把镜头换成近景拍一张再换回去
//   （只改 L.shots / camMode 一两帧，不影响过场计时）
//   拍：坐姿侧面 / 桌下（腿、手有没有穿椅子桌子）、俯视桌面、说话人的脸、拍怪物的手、敲两短一长的手和提示条位置、
//       城主视角三步互动、骰子弹跳和滚进沙发的轨迹、起身离桌、走向后门的脚
//   用法：$env:URL='http://127.0.0.1:8080/?act1=m01'; $env:AP_MAX='200'; node C:\Users\pc\gta-pro.js dnd tests\dnd_cu.js
const autoplay = require('./autoplay.js');
module.exports = async T => {
  await T.waitFor(`!!(window.__lvl && window.__lvl.shot && window.__lvl.cast && window.__lvl.cast.length)`, 120000);
  await T.ev(`(() => { const L = window.__lvl, C = L.scene.position.constructor, V = (x, y, z) => new C(x, y, z);
    const CU = window.__CU = { n: 0, t: performance.now(), mm: 0, dur: 0, log: [] };
    const o = L.shot; L.shot = function (s) { CU.n++; CU.t = performance.now(); CU.mm = s.mm; CU.dur = s.dur; return o.apply(this, arguments); };
    const by = n => L.cast.find(a => a.name === n);
    const yawF = a => { const y = a.root.rotation.y; return V(Math.sin(y), 0, Math.cos(y)); };
    const yawR = a => { const y = a.root.rotation.y; return V(Math.cos(y), 0, -Math.sin(y)); };
    const hips = a => a.bones && a.bones.hips ? a.bones.hips.getWorldPosition(V()) : a.pos.clone().add(V(0, 0.9, 0));
    const hand = (a, s) => { const f = a.bones && a.bones['forearm' + s]; if (!f) return a.head(V()); const h = f.children.find(c => c.isBone) || f; return h.getWorldPosition(V()); };
    const tbl = (x, y, z) => L.S.table.localToWorld(V(x, y, z));
    // 机位预设：返回 { pos, look, mm }
    window.__CAMS = {
      face: n => { const a = by(n); const h = a.head(V()); return { pos: h.clone().addScaledVector(yawF(a), 0.7).add(V(0, 0.03, 0)), look: h, mm: 50 }; },
      faceL: n => { const a = by(n); const h = a.head(V()); return { pos: h.clone().addScaledVector(yawF(a), 0.6).addScaledVector(yawR(a), -0.35), look: h, mm: 50 }; },
      side: n => { const a = by(n); const p = hips(a); return { pos: p.clone().addScaledVector(yawR(a), 1.15).add(V(0, 0.3, 0)).addScaledVector(yawF(a), 0.15), look: p.clone().add(V(0, -0.1, 0)).addScaledVector(yawF(a), 0.2), mm: 28 }; },
      sideL: n => { const a = by(n); const p = hips(a); return { pos: p.clone().addScaledVector(yawR(a), -1.15).add(V(0, 0.3, 0)).addScaledVector(yawF(a), 0.15), look: p.clone().add(V(0, -0.1, 0)).addScaledVector(yawF(a), 0.2), mm: 28 }; },
      hands: n => { const a = by(n); const m = hand(a, 'L').lerp(hand(a, 'R'), 0.5); return { pos: m.clone().addScaledVector(yawF(a), 0.8).addScaledVector(yawR(a), 0.35).add(V(0, 0.4, 0)), look: m, mm: 35 }; },
      handR: n => { const a = by(n); const m = hand(a, 'R').lerp(hand(a, 'L'), 0.5); return { pos: m.clone().addScaledVector(yawR(a), 0.7).add(V(0, 0.3, 0)).addScaledVector(yawF(a), 0.35), look: m, mm: 35 }; },
      armSide: n => { const a = by(n); const h = a.head(V()); return { pos: h.clone().addScaledVector(yawR(a), 1.3).addScaledVector(yawF(a), 0.45).add(V(0, -0.15, 0)), look: h.clone().addScaledVector(yawF(a), 0.35).add(V(0, -0.3, 0)), mm: 30 }; },
      armSideL: n => { const a = by(n); const h = a.head(V()); return { pos: h.clone().addScaledVector(yawR(a), -1.3).addScaledVector(yawF(a), 0.45).add(V(0, -0.15, 0)), look: h.clone().addScaledVector(yawF(a), 0.35).add(V(0, -0.3, 0)), mm: 30 }; },
      feet: n => { const a = by(n); const p = a.pos.clone(); return { pos: p.clone().addScaledVector(yawR(a), 1.6).add(V(0, 0.45, 0)), look: p.clone().add(V(0, 0.25, 0)), mm: 35 }; },
      top: () => ({ pos: tbl(0.75, 1.5, 0.05), look: tbl(0, 0.74, 0), mm: 28 }),
      under: () => ({ pos: tbl(1.9, 0.35, 0.05), look: tbl(0, 0.3, 0), mm: 26 }),
      under2: () => ({ pos: tbl(-0.05, 0.35, 1.95), look: tbl(0, 0.3, 0), mm: 26 }),
      wide: () => ({ pos: tbl(1.6, 1.5, 1.8), look: tbl(0, 0.7, 0), mm: 24 }),
      couch: () => ({ pos: tbl(-0.6, 1.6, 0.2), look: tbl(-1.6, 0.05, -1.4), mm: 30 }),
      dice: () => ({ pos: L.S.d20.getWorldPosition(V()).add(V(0.5, 0.45, 0.5)), look: L.S.d20.getWorldPosition(V()), mm: 40 }),
    };
    window.__cuOn = (k, arg) => { const c = window.__CAMS[k](arg); if (!L.__cuSave) L.__cuSave = { shots: L.shots, mode: L.camMode };
      L.shots = { pos: c.pos, look: c.look, pos2: c.pos, look2: c.look, mm: c.mm, mm2: c.mm, dur: 999, t: 0, ap: 0.25, ap2: 0.25 }; L.camMode = 'cine'; L.applyShot(0); return 1; };
    window.__cuOff = () => { const s = L.__cuSave; if (s) { if (L.shots && L.shots.dur === 999) { L.shots = s.shots; L.camMode = s.mode; } L.__cuSave = null; } return 1; };
    window.__st = () => ({ sub: (L.el && L.el.sub && L.el.sub.innerText) || '', phase: L.phase, n: CU.n, age: performance.now() - CU.t, mm: CU.mm, dur: CU.dur, cine: L.inCine,
      rhythm: (() => { const r = document.querySelector('#lvl .rh, .rh'); return !!(r && getComputedStyle(r).opacity > 0.5); })(), d20: L.S.d20.visible,
      will: L.cast.find(a => a.name === '威尔').motion && L.cast.find(a => a.name === '威尔').motion.playing, mike: L.player.motion && L.player.motion.playing,
      rw: (() => { const lf = a => a.motion && a.motion.life; const w = lf(by('威尔')), m = lf(L.player); return { w: w ? Math.max(w.reachW('L'), w.reachW('R')) : 0, m: m ? Math.max(m.reachW('L'), m.reachW('R')) : 0 }; })() });
    return 1; })()`);
  const sleep0 = T.sleep.bind(T), tap0 = T.tap.bind(T);
  T.tap = (k, ms) => k === 'Backspace' ? sleep0(ms || 40) : tap0(k, ms);
  const st = () => T.ev(`window.__st()`).catch(() => null);
  // 近景：换机位 → 等两帧 → 拍 → 换回
  const cu = async (name, k, arg) => { await T.ev(`window.__cuOn(${JSON.stringify(k)}, ${JSON.stringify(arg ?? null)})`).catch(e => T.note({ cuErr: name + ' ' + e })); await sleep0(90); await T.shot(name).catch(() => {}); await T.ev(`window.__cuOff()`).catch(() => {}); };
  const done = new Set(); const once = async (key, fn) => { if (done.has(key)) return; done.add(key); await fn(); };
  let stop = false, lastSub = '', faceN = 0, m2 = 0, m2t = 0, outN = 0, outT = 0, upT = 0;
  const poll = (async () => { while (!stop) {
    await sleep0(80);
    const s = await st(); if (!s) continue;
    if (s.phase === 'm01-1' && /地道里/.test(s.sub)) await once('seats', async () => {
      await T.shot('def-first');
      await cu('seat-mike-side', 'side', '麦克'); await cu('seat-mike-sideL', 'sideL', '麦克');
      await cu('seat-will-side', 'side', '威尔'); await cu('seat-will-sideL', 'sideL', '威尔');
      await cu('table-top', 'top'); await cu('under-E', 'under'); await cu('under-S', 'under2'); await cu('wide', 'wide');
      await cu('face-mike-talk', 'face', '麦克'); await cu('hands-mike', 'hands', '麦克'); await cu('hands-will', 'hands', '威尔');
    });
    if ((s.mm === 70 || (s.mm === 60 && s.dur === 1.9)) && s.age > 250) await once('slam', async () => { await T.shot('def-slam-reach'); await cu('slam-arm', 'armSide', '麦克'); await sleep0(120); await T.shot('def-slam-lift'); await cu('slam-arm2', 'armSideL', '麦克'); await sleep0(200); await T.shot('def-slam-down'); await sleep0(300); await T.shot('def-slam-after'); });
    if (s.phase === 'm01-1' && s.rw.w > 0.9 && !s.rhythm) await once('pick1', async () => { await T.shot('def-rh-pick'); await cu('rh-pick-arm', 'armSideL', '威尔'); });
    if (s.sub !== lastSub) {
      lastSub = s.sub;
      const who = (s.sub.match(/^(麦克|威尔)/) || [])[1];
      if (who && faceN < 6 && s.phase === 'm01-1') { faceN++; await sleep0(500); await T.shot('def-say-' + faceN); await cu('face-' + faceN + '-' + (who === '麦克' ? 'mike' : 'will'), 'faceL', who); await cu('face-' + faceN + '-other', 'faceL', who === '麦克' ? '威尔' : '麦克'); }
      if (/我看见了/.test(s.sub)) await once('whisper', async () => { await sleep0(500); await T.shot('def-whisper'); await cu('whisper-will', 'faceL', '威尔'); await cu('whisper-mike', 'faceL', '麦克'); });
    }
    if (s.rhythm) await once('rhythm', async () => { await T.shot('def-rhythm'); await cu('rhythm-arm', 'armSideL', '威尔'); await sleep0(150); await T.shot('def-rhythm2'); await cu('rhythm-hands', 'handR', '威尔'); });
    if (s.phase === 'm01-2' && !s.cine && Date.now() - m2t > 1600 && m2 < 6) { m2t = Date.now(); m2++; await T.shot('dm-view-' + m2); }
    if (s.phase === 'm01-2' && !s.cine && s.rw.m > 0.9) await once('dmr' + m2, async () => { await T.shot('dm-reach-' + m2); await cu('dm-reach-arm-' + m2, 'armSide', '麦克'); });
    if (s.phase === 'm01-2' && s.cine && s.rw.w > 0.9) await once('pick2', async () => { await T.shot('def-roll-pick'); await cu('roll-pick-arm', 'armSideL', '威尔'); });
    if (s.phase === 'm01-2' && s.cine && s.mm === 35 && s.dur === 1.9) await once('roll', async () => {
      await sleep0(350); await T.shot('roll-1'); await sleep0(350); await T.shot('roll-2'); await cu('roll-couch1', 'couch'); await sleep0(300); await cu('roll-couch2', 'couch'); await sleep0(250); await cu('roll-dice', 'dice'); });
    if (s.phase === 'm01-2' && s.cine && s.mike === 'stand_up' && !upT) { upT = Date.now(); }
    if (upT && Date.now() - upT > 300) await once('up1', async () => { await T.shot('def-standup-1'); await cu('standup-mike-side', 'side', '麦克'); await cu('standup-will-side', 'sideL', '威尔'); });
    if (upT && Date.now() - upT > 1300) await once('up2', async () => { await T.shot('def-standup-2'); await cu('standup2-mike-side', 'side', '麦克'); await cu('standup2-will-side', 'sideL', '威尔'); });
    if (s.phase === 'm01-out' && Date.now() - outT > 1200 && outN < 6) { outT = Date.now(); outN++; await T.shot('out-' + outN); if (outN % 2) await cu('out-will-feet-' + outN, 'feet', '威尔'); }
    if (s.phase === 'm01-ride') stop = true;
  } })();
  try { await autoplay(T); } catch (e) { T.note({ apErr: String(e).slice(0, 200) }); }
  stop = true; await poll;
};
