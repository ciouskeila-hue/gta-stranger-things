// tests/anim_ab.js — 角色动画改前 / 改后对比：同一机位、同一时刻
//   页面里每帧检查一组“时刻”（按游戏状态判定，不按真实时间），命中的那一帧把时间冻住（state.timeScale），
//   拍默认镜头 + 指定的近景机位，量一下数（鞋底离地、穿插），再放开。
//   改前 / 改后 = 同一脚本跑两次：OFF=seatFeet,grip（逗号分隔，关掉 motion-life 里 LIFE_FIX 的这些项）
//   用法：$env:URL='http://127.0.0.1:8080/?act1=m01'; $env:OFF='seatFeet'; node C:\Users\pc\gta-pro.js abx tests\anim_ab.js
//   ONLY=sit,slamOver 只拍这几个时刻（拍完就结束，不跑完整关）
const autoplay = require('./autoplay.js');
module.exports = async T => {
  await T.waitFor(`!!(window.__lvl && window.__lvl.shot && window.__lvl.cast && window.__lvl.cast.length)`, 120000);
  const OFF = (process.env.OFF || '').split(',').filter(Boolean), ONLY = (process.env.ONLY || '').split(',').filter(Boolean);
  await T.ev(`(() => { if (!window.__lifeFix) return 0; for (const k of ${JSON.stringify(OFF)}) window.__lifeFix[k] = false; window.__abOff = ${JSON.stringify(OFF)}; return 1; })()`);
  await T.ev(`(() => { const L = window.__lvl, C = L.scene.position.constructor, V = (x, y, z) => new C(x, y, z);
    const by = n => L.cast.find(a => a.name === n);
    const AB = window.__AB = { hit: null, done: new Set(), log: [], say: null, only: ${JSON.stringify(ONLY)} };
    // 台词钩子：谁在说、从游戏时间几秒开始
    const say0 = L.say; L.say = function (who, text, extra) { AB.say = { who: String(who || '').replace(/（.*）/, ''), text: String(text), t0: L.t }; AB.sayN = (AB.sayN || 0) + 1; return say0.apply(this, arguments); };
    const play = a => { const p = a && a.motion && a.motion.playing; return p ? (typeof p === 'string' ? p : (p.id || p.name || '')) : ''; };
    AB.since = {};   // 某个动作开始播的游戏时间
    const fig = () => L.S.monsterFig && L.S.monsterFig.visible ? L.S.monsterFig.position : null;
    const rw = n => { const a = by(n), l = a && a.motion && a.motion.life; return l ? Math.max(l.reachW('L'), l.reachW('R')) : 0; };
    const sayIs = (who, re, dt) => AB.say && AB.say.who === who && re.test(AB.say.text) && L.t - AB.say.t0 > dt;
    const playFor = (n, id, dt) => AB.since[n + ':' + id] != null && L.t - AB.since[n + ':' + id] > dt;
    // 各关的时刻：[名字, 判定]
    AB.moments = {
      m01: [
        ['sit', () => L.phase === 'm01-1' && sayIs('麦克', /地道里/, 2.0)],
        ['seatTalk', () => L.phase === 'm01-1' && sayIs('麦克', /来不及了/, 1.6)],
        ['slamReach', () => L.phase === 'm01-1' && fig() && rw('麦克') > 0.95 && fig().z > 0.49],
        ['slamOver', () => L.phase === 'm01-1' && fig() && rw('麦克') > 0.5 && fig().z < 0.36 && fig().y > 0.9],
        ['slamDown', () => L.phase === 'm01-1' && fig() && rw('麦克') > 0.5 && fig().z < 0.2 && fig().y < 0.8],
        ['dice', () => L.phase === 'm01-1' && rw('威尔') > 0.97 && L.S.d20.position.y > 0.77],
        ['push', () => L.phase === 'm01-2' && rw('麦克') > 0.97 && !L.inCine],
        ['push2', () => L.phase === 'm01-2' && rw('麦克') > 0.9 && !L.inCine && fig() && fig().z < 0.11],
        ['throw', () => L.phase === 'm01-2' && L.inCine && sayIs('威尔', /火球/, 0.0) && rw('威尔') > 0.97],
        ['standW', () => playFor('威尔', 'stand_up', 0.7)],
        ['standM', () => playFor('麦克', 'stand_up', 1.1)],
      ],
      m02: [
        ['phone', () => L.phase === 'm02-1' && sayIs('乔伊斯', /他不在你们那儿/, 1.5)],
        ['talk1', () => sayIs('麦克', /他刚才没回我家/, 1.2)],
        ['talk2', () => sayIs('乔伊斯', /九点零五/, 1.2)],
        ['ring', () => sayIs('乔伊斯', /你先别挂/, 1.0)],
        ['hand', () => sayIs('麦克', /从我这里看/, 1.2)],
      ],
      m03: [
        ['cup', () => rw('霍普') > 0.97 && L.S.coffee && L.S.coffee.position.x > 3.4 && L.S.coffee.position.x < 3.55],
        ['q1', () => sayIs('霍普', /从转弯那个地方说/, 1.5)],
        ['a1', () => sayIs('麦克', /看见了/, 1.2)],
        ['bell', () => sayIs('麦克', /车铃有胶带/, 1.5)],
      ],
      // m04 / m05 是同一个关卡对象（L.id 都是 m04）：?act1=m04 一路跑到 m05 结束，?act1=m05 从 m05 开始
      m04: [ ['talkA', () => AB.sayN === 1 && L.t - AB.say.t0 > 1.2], ['talkB', () => AB.sayN === 4 && L.t - AB.say.t0 > 1.2], ['car', () => sayIs('霍普', /先给拜尔斯家回个电话/, 1.0)] ],
      m05: [ ['m05a', () => AB.sayN === 2 && L.t - AB.say.t0 > 1.2], ['m05b', () => AB.sayN === 5 && L.t - AB.say.t0 > 1.2] ],
    };
    const list = (AB.moments[L.id] || []).filter(m => !AB.only.length || AB.only.includes(m[0]));
    AB.left = () => list.filter(m => !AB.done.has(m[0])).length;
    const tick = () => {
      const L = window.__lvl; if (!L || AB.hit) return;
      for (const a of L.cast) { const p = play(a); const k = a.name + ':' + p; if (p && AB.since[k] == null) AB.since[k] = L.t; if (!p) for (const s of Object.keys(AB.since)) if (s.startsWith(a.name + ':')) delete AB.since[s]; }
      for (const [n, f] of list) { if (AB.done.has(n)) continue; let ok = false; try { ok = f(); } catch (e) {} if (ok) { AB.done.add(n); AB.hit = n; L.api.state.timeScale = 0.0005; AB.log.push({ n, t: +L.t.toFixed(2), phase: L.phase }); break; } }
    };
    const raf0 = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = cb => raf0(t => { try { tick(); } catch (e) {} cb(t); });
    // 近景机位
    const yawF = a => { const y = a.root.rotation.y; return V(Math.sin(y), 0, Math.cos(y)); }, yawR = a => { const y = a.root.rotation.y; return V(Math.cos(y), 0, -Math.sin(y)); };
    const hips = a => a.bones && a.bones.hips ? a.bones.hips.getWorldPosition(V()) : a.pos.clone().add(V(0, 0.9, 0));
    const hand = (a, s) => { const b = a.findBone && a.findBone(s === 'L' ? 'LeftHand' : 'RightHand'); return b ? b.getWorldPosition(V()) : a.head(V()); };
    const nearHand = a => { const l = a.motion && a.motion.life; if (!l) return 'R'; return l.reachW('L') > l.reachW('R') ? 'L' : 'R'; };
    window.__CAMS = {
      side: (n, s) => { const a = by(n), p = hips(a); return { pos: p.clone().addScaledVector(yawR(a), 1.15 * s).add(V(0, 0.25, 0)).addScaledVector(yawF(a), 0.2), look: p.clone().add(V(0, -0.15, 0)).addScaledVector(yawF(a), 0.22), mm: 28 }; },
      feet: (n, s) => { const a = by(n), p = hips(a); const f = p.clone().addScaledVector(yawF(a), 0.35); f.y = a.pos.y + 0.12; return { pos: f.clone().addScaledVector(yawR(a), 0.75 * s).addScaledVector(yawF(a), 0.35).add(V(0, 0.12, 0)), look: f, mm: 32 }; },
      front: n => { const a = by(n), h = a.head(V()); return { pos: h.clone().addScaledVector(yawF(a), 1.5).add(V(0, 0.1, 0)), look: h.clone().addScaledVector(yawF(a), 0.3).add(V(0, -0.3, 0)), mm: 30 }; },
      armSide: (n, s) => { const a = by(n), h = a.head(V()); return { pos: h.clone().addScaledVector(yawR(a), 1.3 * s).addScaledVector(yawF(a), 0.45).add(V(0, -0.1, 0)), look: h.clone().addScaledVector(yawF(a), 0.4).add(V(0, -0.2, 0)), mm: 30 }; },
      hand: (n, s) => { const a = by(n), sd = s || nearHand(a), p = hand(a, sd); return { pos: p.clone().addScaledVector(yawR(a), (sd === 'L' ? -1 : 1) * 0.35).addScaledVector(yawF(a), 0.25).add(V(0, 0.18, 0)), look: p, mm: 45 }; },
      wide: (n, s) => { const a = by(n), p = hips(a); return { pos: p.clone().addScaledVector(yawR(a), 2.4 * (s || 1)).addScaledVector(yawF(a), 1.2).add(V(0, 0.4, 0)), look: p.clone().addScaledVector(yawF(a), 0.3), mm: 24 }; },
      stand: (n, s) => { const a = by(n), p = hips(a); return { pos: p.clone().addScaledVector(yawR(a), 1.7 * (s || 1)).addScaledVector(yawF(a), 0.9).add(V(0, 0.5, 0)), look: p.clone().addScaledVector(yawF(a), 0.25).add(V(0, 0.1, 0)), mm: 30 }; },
      stand2: (n, s) => { const a = by(n), p = hips(a); return { pos: p.clone().addScaledVector(yawR(a), 0.9 * (s || 1)).addScaledVector(yawF(a), 1.3).add(V(0, 0.9, 0)), look: p.clone().addScaledVector(yawF(a), 0.3).add(V(0, 0.15, 0)), mm: 30 }; },
    };
    window.__cuOn = (k, a, b) => { const c = window.__CAMS[k](a, b); if (!L.__cuSave) L.__cuSave = { shots: L.shots, mode: L.camMode };
      L.shots = { pos: c.pos, look: c.look, pos2: c.pos, look2: c.look, mm: c.mm, mm2: c.mm, dur: 999, t: 0, ap: 0.15, ap2: 0.15 }; L.camMode = 'cine'; L.applyShot(0); return 1; };
    window.__cuOff = () => { const s = L.__cuSave; if (s) { L.shots = s.shots; L.camMode = s.mode; L.__cuSave = null; } return 1; };
    // 量数：鞋底离地（每只脚最低的脚部顶点 − 地面）、胯离椅面（m01）
    window.__meas = n => { const a = by(n); if (!a || !a.model || !a.vis) return null; a.model.updateMatrixWorld(true);
      const g = a.root.position.y - (a.yOff || 0), fl = a.findBone && a.findBone('LeftFoot'), fr = a.findBone && a.findBone('RightFoot'); if (!fl || !fr) return null;
      const pl = fl.getWorldPosition(V()), pr = fr.getWorldPosition(V()), lo = [9, 9], v = V();
      a.model.traverse(m => { if (!m.isSkinnedMesh || !m.visible) return; const P = m.geometry.attributes.position;
        for (let i = 0; i < P.count; i += 2) { v.fromBufferAttribute(P, i); m.applyBoneTransform(i, v); v.applyMatrix4(m.matrixWorld); if (v.y > g + 0.25) continue;
          const k = v.distanceToSquared(pl) < v.distanceToSquared(pr) ? 0 : 1; if (v.y < lo[k]) lo[k] = v.y; } });
      const out = { sole: lo.map(y => +(y - g).toFixed(3)), hipY: +(hips(a).y - g).toFixed(3) };
      const l = a.motion && a.motion.life; if (l && l.reachDbg) out.reach = [l.reachDbg('L'), l.reachDbg('R')];
      return out; };
    return 1; })()`);
  const sleep0 = T.sleep.bind(T);
  const tap0 = T.tap.bind(T); T.tap = (k, ms) => k === 'Backspace' ? sleep0(ms || 40) : tap0(k, ms);
  const tag = process.env.TAG || (OFF.length ? 'before' : 'after');
  const cu = async (name, k, a, b) => { await T.ev(`window.__cuOn(${JSON.stringify(k)}, ${JSON.stringify(a ?? null)}, ${JSON.stringify(b ?? null)})`).catch(() => {}); await sleep0(120); await T.shot(name).catch(() => {}); await T.ev(`window.__cuOff()`).catch(() => {}); };
  // 每个时刻拍哪些
  const PLAN = {
    sit: [['side', '麦克', 1], ['side', '麦克', -1], ['side', '威尔', 1], ['feet', '麦克', 1], ['feet', '威尔', -1], ['side', '卢卡斯', 1], ['side', '达斯汀', 1]],
    seatTalk: [['front', '麦克'], ['side', '威尔', 1]],
    slamReach: [['armSide', '麦克', 1], ['armSide', '麦克', -1]],
    slamOver: [['armSide', '麦克', -1], ['armSide', '麦克', 1], ['front', '麦克']],
    slamDown: [['armSide', '麦克', 1], ['hand', '麦克']],
    dice: [['hand', '威尔'], ['armSide', '威尔', 1]],
    push: [['hand', '麦克'], ['armSide', '麦克', -1]],
    throw: [['hand', '威尔']],
    standW: [['wide', '威尔', 1], ['side', '威尔', -1], ['stand', '威尔', 1], ['stand', '威尔', -1], ['stand2', '威尔', 1], ['stand2', '威尔', -1]],
    standM: [['wide', '麦克', 1], ['side', '麦克', -1], ['stand', '麦克', 1], ['stand', '麦克', -1], ['stand2', '麦克', 1], ['stand2', '麦克', -1]],
    push2: [['hand', '麦克'], ['armSide', '麦克', -1]],
    phone: [['hand', '乔伊斯']], ring: [['hand', '乔伊斯'], ['front', '乔伊斯']], hand: [['hand', '麦克'], ['front', '麦克']],
    cup: [['hand', '霍普']],
  };
  const meas = { sit: ['麦克', '威尔', '卢卡斯', '达斯汀'], seatTalk: ['麦克'], standW: ['威尔'], standM: ['麦克'], slamReach: ['麦克'], slamOver: ['麦克'], slamDown: ['麦克'], dice: ['威尔'], push: ['麦克'], push2: ['麦克'], throw: ['威尔'], cup: ['霍普'], hand: ['麦克'], ring: ['乔伊斯'], phone: ['乔伊斯'] };
  let stop = false;
  const CAPN = +(process.env.CAPN || 99);
  const poll = (async () => { while (!stop) {
    await sleep0(150);
    const h = await T.ev(`(() => { const A = window.__AB; return A ? { hit: A.hit, left: A.left() } : null; })()`).catch(() => null);
    if (!h) continue;
    if (h.hit) {
      await T.shot(`${h.hit}-${tag}`).catch(() => {});
      for (const [k, a, b] of (PLAN[h.hit] || []).slice(0, CAPN)) await cu(`${h.hit}-${k}${b === -1 ? 'L' : b === 1 ? 'R' : ''}-${a}-${tag}`, k, a, b);
      const m = {}; for (const n of meas[h.hit] || []) m[n] = await T.ev(`window.__meas(${JSON.stringify(n)})`).catch(e => String(e).slice(0, 120));
      T.note({ moment: h.hit, meas: m }); T.__lh = Date.now();
      await T.ev(`(() => { window.__AB.hit = null; window.__lvl.api.state.timeScale = null; return 1; })()`).catch(() => {});
    } else if (h.left === 0 || (T.__lh && Date.now() - T.__lh > 150000)) stop = true;
  } })();
  const ap = autoplay(T).catch(e => T.note({ apErr: String(e).slice(0, 200) }));
  await Promise.race([ap, (async () => { while (!stop) await sleep0(200); })()]);
  stop = true; await poll;
  T.note({ ab: await T.ev(`window.__AB.log`).catch(() => null), off: OFF, errs: T.errs.slice(0, 5) });
};
