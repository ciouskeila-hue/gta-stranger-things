// lv-m06m07.js — 第二幕 · 灯墙：m06「墙里的声音」、m07「RUN」（麦克，拜尔斯家）
//   m06：玄关接纸盒 → 拿录音机听三处（电话边 / 门边 / 内墙旧插座）→ 贴最后三张字母、扣回松脱的灯、挪开堵侧门的椅子 → 关大灯、录音
//   m07：问暗号（两短一长，玩家跟着节奏按）→ 读灯 R、U、N（看着亮的那颗）→ 墙纸鼓起 / 黑斑 / 波纹 → 收录音机、开侧门撤到侧廊 → 廊外回放
//   场景：set-m06m07.js（buildByers 的灯墙版 + 第二张彩灯光照贴图）；底座：levelkit.js
import * as THREE from './vendor/three.module.min.js';
import { createLevel, V, clamp, lerp, ease, fovOf } from './levelkit.js';
import { buildByersM06, hookBake, SLOT, ROWS, HOT, wallDisp } from './set-m06m07.js';
import { audioCore } from './sfx.js';

const COLORS = { '麦克': '#9fd0ff', '乔伊斯': '#ffb0a6', '威尔': '#ffd08a' };
const angWrap = d => { while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
const CSS = `
#lvl .wave{position:absolute;right:3vw;bottom:9vh;width:300px;padding:8px 10px 6px;background:rgba(8,10,10,.62);border:1px solid rgba(255,255,255,.14);border-radius:4px;opacity:0;transition:opacity .35s}
#lvl .wave.on{opacity:1}#lvl .wave canvas{display:block;width:280px;height:64px}
#lvl .wave .hd{display:flex;justify-content:space-between;font:600 11px/16px "Courier New",monospace;letter-spacing:2px;color:#cfd6d0}
#lvl .wave .hd b{color:#ff4a3a;font-weight:700}#lvl .wave .ft{font:11px/15px "Microsoft YaHei";color:#9fb0aa;margin-top:3px;min-height:15px}
#lvl .rd{position:absolute;left:50%;top:9vh;transform:translateX(-50%);display:flex;gap:14px;opacity:0;transition:opacity .4s}
#lvl .rd.on{opacity:1}
#lvl .rd i{display:block;width:54px;height:62px;background:rgba(230,222,200,.12);border:1px dashed rgba(240,235,220,.35);border-radius:3px;font:900 40px/62px "Arial Black",Impact,sans-serif;font-style:normal;text-align:center;color:#f4efe2;text-shadow:0 0 18px rgba(255,190,120,.9)}
#lvl .rd i.ok{background:rgba(236,228,206,.9);color:#0d0b09;border:1px solid #fff;text-shadow:none}
#lvl .rh2{position:absolute;left:50%;top:30%;transform:translateX(-50%);display:flex;gap:14px;align-items:center;opacity:0;transition:opacity .3s}
#lvl .rh2.on{opacity:1}
#lvl .rh2 i{display:block;width:18px;height:18px;border-radius:50%;border:1px solid rgba(255,226,176,.6);background:transparent;transition:background .08s}
#lvl .rh2 i.l{width:64px;border-radius:9px}#lvl .rh2 i.on{background:#ffe2b0;box-shadow:0 0 14px #ffb060}#lvl .rh2 i.bad{background:#c0402a;box-shadow:0 0 14px #c0402a}
#lvl .pick{background:#2a241c;padding:18px 22px 14px;border-radius:4px;box-shadow:0 10px 40px rgba(0,0,0,.8);font:14px "Microsoft YaHei";color:#efe8d4;text-align:center}
#lvl .pick h3{margin:0 0 12px;font-size:15px;font-weight:600;letter-spacing:1px}#lvl .pick p{margin:10px 0 0;min-height:1.4em;color:#e8c8a0}
#lvl .pick .row{display:flex;gap:16px;justify-content:center}
#lvl .pick .row div{width:86px;height:80px;background:#ebe4d0;color:#0d0b09;font:900 54px/80px "Arial Black",Impact,sans-serif;cursor:pointer;box-shadow:0 3px 10px rgba(0,0,0,.6);transform:rotate(-2deg)}
#lvl .pick .row div:nth-child(2){transform:rotate(1.5deg)}#lvl .pick .row div:hover{outline:3px solid #ffb060}#lvl .pick .row div.used{opacity:.25;pointer-events:none}
#lvl .rainx{position:absolute;inset:0;opacity:0;transition:opacity .5s;pointer-events:none;background:radial-gradient(circle at 20% 30%,rgba(160,180,200,.18) 0 2px,transparent 3px),radial-gradient(circle at 70% 60%,rgba(160,180,200,.16) 0 3px,transparent 4px);background-size:37px 53px,61px 71px}
`;

// ---------------------------------------------------------------- 本关自己的几种声音（墙后的擦响、磁带底噪、灯泡的“嗒”、墙板闷响 …）
function makeFx() {
  const A = audioCore();
  if (!A) return new Proxy({}, { get: () => () => {} });
  const { ctx, master, verb, noiseBuf } = A;
  const out = ctx.createGain(); out.gain.value = 0.9; out.connect(master);
  const wet = ctx.createGain(); wet.gain.value = 0.35; out.connect(wet); if (verb) wet.connect(verb);
  const now = () => ctx.currentTime;
  const noise = (loop = false) => { const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = loop; return s; };
  const env = (g, t0, a, peak, d) => { g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(peak, t0 + a); g.gain.exponentialRampToValueAtTime(0.0001, t0 + a + d); };
  const burst = ({ t = 0, type = 'bandpass', f0 = 1200, f1 = f0, q = 1, gain = 0.3, a = 0.005, d = 0.2, rate = 1 }) => {
    const t0 = now() + t, s = noise(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t0); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t0 + a + d);
    s.playbackRate.value = rate; env(g, t0, a, gain, d); s.connect(f).connect(g).connect(out); s.start(t0, Math.random() * 1.5); s.stop(t0 + a + d + 0.1);
  };
  const tone = ({ t = 0, f0 = 200, f1 = f0, type = 'sine', gain = 0.2, a = 0.004, d = 0.3 }) => {
    const t0 = now() + t, o = ctx.createOscillator(), g = ctx.createGain(); o.type = type;
    o.frequency.setValueAtTime(f0, t0); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + a + d);
    env(g, t0, a, gain, d); o.connect(g).connect(out); o.start(t0); o.stop(t0 + a + d + 0.05);
  };
  // 循环层：磁带底噪（录音机拿在手里时）、彩灯变压器的嗡声
  const hissG = ctx.createGain(); hissG.gain.value = 0;
  { const s = noise(true), f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 2600; const f2 = ctx.createBiquadFilter(); f2.type = 'lowpass'; f2.frequency.value = 9000; s.connect(f).connect(f2).connect(hissG).connect(out); s.start(); }
  const humG = ctx.createGain(); humG.gain.value = 0;
  { for (const [fr, gn] of [[60, 0.5], [120, 0.3], [180, 0.12]]) { const o = ctx.createOscillator(); o.frequency.value = fr; const g = ctx.createGain(); g.gain.value = gn; o.connect(g).connect(humG); o.start(); } humG.connect(out); }
  const lvl = (g, v, s = 0.3) => { g.gain.cancelScheduledValues(now()); g.gain.setTargetAtTime(v, now(), s); };
  return {
    hiss: v => lvl(hissG, v * 0.05), hum: v => lvl(humG, v * 0.012),
    // 墙后的擦响：低沉的“沙——”，像指甲 / 鞋底刮过石膏板
    scrape(k = 1) { burst({ type: 'bandpass', f0: 520, f1: 260, q: 2.5, gain: 0.22 * k, a: 0.18, d: 0.7 }); burst({ t: 0.1, type: 'bandpass', f0: 1500, f1: 900, q: 4, gain: 0.05 * k, a: 0.2, d: 0.5 }); tone({ f0: 70, f1: 55, gain: 0.06 * k, a: 0.2, d: 0.7 }); },
    // 鞋底擦地般的闷响（R 亮时）
    sole() { burst({ type: 'lowpass', f0: 600, f1: 140, q: 1, gain: 0.35, a: 0.01, d: 0.28 }); tone({ f0: 90, f1: 50, gain: 0.25, d: 0.25 }); },
    // 灯丝：亮的时候“嗒”一下 + 一点点电流
    tick(k = 1) { burst({ type: 'highpass', f0: 4200, q: 0.8, gain: 0.05 * k, a: 0.001, d: 0.03 }); tone({ f0: 120, f1: 118, type: 'square', gain: 0.012 * k, d: 0.12 }); },
    pop() { burst({ type: 'highpass', f0: 2400, f1: 1200, q: 0.7, gain: 0.45, a: 0.001, d: 0.09 }); burst({ t: 0.02, type: 'bandpass', f0: 5200, f1: 3000, q: 3, gain: 0.12, d: 0.4 }); },
    // 墙纸鼓起来时的闷响、墙板呻吟
    groan(d = 1.2) { tone({ f0: 46, f1: 38, type: 'sawtooth', gain: 0.07, a: 0.25, d }); burst({ type: 'lowpass', f0: 300, f1: 90, q: 2, gain: 0.25, a: 0.2, d: d * 0.9 }); burst({ t: 0.3, type: 'bandpass', f0: 2200, f1: 1600, q: 8, gain: 0.04, a: 0.3, d: d * 0.6 }); },
    thump() { tone({ f0: 70, f1: 32, gain: 0.5, a: 0.003, d: 0.5 }); burst({ type: 'lowpass', f0: 900, f1: 120, q: 0.8, gain: 0.5, a: 0.002, d: 0.3 }); },
    crack() { burst({ type: 'highpass', f0: 1800, f1: 900, q: 0.9, gain: 0.5, a: 0.001, d: 0.07 }); burst({ t: 0.05, type: 'bandpass', f0: 700, f1: 300, q: 2, gain: 0.3, d: 0.25 }); },
    clink() { tone({ f0: 2400, f1: 2300, gain: 0.08, d: 0.25 }); tone({ t: 0.18, f0: 1900, gain: 0.06, d: 0.2 }); burst({ t: 0.32, type: 'bandpass', f0: 1200, f1: 600, q: 2, gain: 0.08, d: 0.2 }); },
    slide() { burst({ type: 'bandpass', f0: 3000, f1: 1500, q: 1.2, gain: 0.06, a: 0.05, d: 0.4 }); },
    click() { burst({ type: 'bandpass', f0: 3200, f1: 2000, q: 3, gain: 0.25, a: 0.001, d: 0.03 }); tone({ f0: 700, f1: 500, gain: 0.05, d: 0.04 }); },
    rewind(d = 1.2) { tone({ f0: 300, f1: 1800, type: 'sawtooth', gain: 0.025, a: 0.05, d }); burst({ type: 'bandpass', f0: 2600, f1: 4000, q: 2, gain: 0.05, a: 0.05, d }); },
    rain() { burst({ type: 'highpass', f0: 3500, f1: 2500, q: 0.5, gain: 0.08, a: 0.1, d: 0.8 }); },
  };
}

export function createMission(api) { return level(api, api.mission === 'm07' ? 'm07' : 'm06'); }

function level(api, M) {
  let L;
  const W = {};
  const reset = () => Object.assign(W, {
    door: 0, sd: 0, boxAt: 'joyce', recAt: 'floor', chairAt: 'door', placed: { X: false, Y: false, Z: false }, looseFixed: false,
    rec: { phone: false, door: false, wall: false }, recording: null, recT: 0,
    gm: 1, gmT: 1, gmRate: 3, xprog: 'glow', hl: -1, flick: false, led: 0,
    rhythm: [], read: [], quake: false, escape: false, outside: false, cupDown: false, sheetsHeld: false, said: {},
  });
  reset();
  const isM6 = M === 'm06';
  const cfg = {
    id: M, colors: COLORS, build: r => buildByersM06(r), bakeUrl: './assets/act2/m06',
    expoIn: 1.05, expoOut: 2.0, camIn: 1.75, fillIn: 0.04, fillOut: 0.16, firstCp: isM6 ? 'door' : 'ask',
    setup(cp) { setup(cp); },
    async run(cp) { if (isM6) await runM06(cp); else await runM07(cp); },
    update(dt) { update(dt); },
    onKey(e) { return onKey(e); },
    onKeyUp(e) { onKeyUp(e); },
    debug: () => ({ W: { ...W, placed: { ...W.placed }, rec: { ...W.rec } }, joyce: joyce.pos.toArray().map(v => +v.toFixed(2)), lm: { main: +S.lm.main.value.toFixed(2), xmas: +S.lm.xmas.value.toFixed(2), K2: S.lm.K2, xmasOk: !!S.lm.tex2.value, em: L.bake && L.bake.mats ? L.bake.mats.filter(m => m.userData.em0 != null).map(m => m.name + ':' + m.emissiveIntensity.toFixed(2)) : null }, zone: S.lightZone, blocked: L.blockedShots.length }),
  };
  L = createLevel(api, cfg);
  const { state } = api, S = L.S, au = L.au;
  hookBake(L, S);
  const fx = makeFx();
  L.fx = fx; L.blockedShots = []; L.m6 = { SLOT };
  { const st = document.createElement('style'); st.textContent = CSS; L.ui.appendChild(st); }
  const mike = L.actor('mike', { player: true, armDamp: 0.45, name: '麦克' });
  const joyce = L.actor('carla', { name: '乔伊斯' });
  L.setPlayer(mike); L.speakers = { '麦克': mike, '乔伊斯': joyce };
  // 不等的 tween / wait（门、灯、杯子 …）在重来 / 结束时会被整批作废：吃掉作废，其他错误照常报
  const bg = p => { if (p && p.catch) p.catch(e => { if (!e || !e.abort) console.error(e); }); return p; };
  { const add0 = L.addInteract; L.addInteract = o => add0({ ...o, use: it => bg(o.use(it)) }); }
  const head = a => () => a.head(V());
  const off = (a, x, y, z) => () => a.head(V()).add(V(x, y, z));
  const handOf = (a, side) => { const k = side + 'Hand'; a._h = a._h || {}; if (a._h[k] === undefined) a._h[k] = (a.findBone && (a.findBone(k) || a.findBone('mixamorig' + k) || a.findBone(side === 'Right' ? 'hand_r' : 'hand_l') || a.findBone(side === 'Right' ? 'Hand_R' : 'Hand_L'))) || null; return a._h[k]; };

  // ---------------------------------------------------------------- 过场镜头：开拍时查一遍机位到看点之间有没有东西挡着
  {
    const shot0 = L.shot, rc = new THREE.Raycaster();
    const val = v => (typeof v === 'function' ? v() : v).clone();
    const check = (p, l, o) => {
      const d = l.clone().sub(p), dist = d.length(); if (dist < 0.2) return;
      rc.set(p, d.normalize()); rc.near = 0.05; rc.far = dist - 0.25;
      // 只对静态的不透明网格做（角色是蒙皮网格，射线要逐顶点蒙皮，很慢）
      const cands = []; S.scene.traverse(q => { if (q.isMesh && !q.isSkinnedMesh && !q.isInstancedMesh && q.visible && q.material && !q.material.transparent && !q.material.isShaderMaterial && !/letter:/.test(q.name) && !underCast(q)) cands.push(q); });
      const hits = rc.intersectObjects(cands, false);
      if (hits.length) { const rec = { lvl: M, phase: L.phase, pos: p.toArray().map(v => +v.toFixed(2)), look: l.toArray().map(v => +v.toFixed(2)), hit: hits[0].object.name || hits[0].object.type, at: +hits[0].distance.toFixed(2), mm: o.mm }; L.blockedShots.push(rec); (window.__blockedAll = window.__blockedAll || []).push(rec); }
    };
    const underCast = o => { for (let q = o; q; q = q.parent) if (L.cast.some(c => c.root === q)) return true; return false; };
    L.shot = o => { const pr = shot0(o); if (!L.skipping) { const T0 = performance.now(); try { check(val(o.pos), val(o.look), o); if (o.pos2 || o.look2) check(val(o.pos2 || o.pos), val(o.look2 || o.look), o); } catch (e) { } const ms = performance.now() - T0; if (ms > 12 && L.m6.evlog) L.m6.evlog('shotcheck ' + ms.toFixed(0) + 'ms'); } return pr; };
  }

  // ---------------------------------------------------------------- 寻路（脚本里让人走到某处时用：0.12 m 网格 A*，绕开家具）
  function route(from, to) {
    const T0 = performance.now(), r = route0(from, to), ms = performance.now() - T0;
    if (ms > 12 && L.m6.evlog) L.m6.evlog('route ' + ms.toFixed(0) + 'ms');
    return r;
  }
  function route0(from, to) {
    const x0 = -3.2, z0 = -0.4, cs = 0.12, nx = Math.ceil((14.5 - x0) / cs), nz = Math.ceil((9 - z0) / cs);
    const all = S.solids.concat(L.dynSolids()), RR = 0.27;
    const blocked = (x, z) => { for (const s of all) { const cx = clamp(x, s[0], s[2]), cz = clamp(z, s[1], s[3]); if ((x - cx) ** 2 + (z - cz) ** 2 < RR * RR) return true; } return false; };
    const id = (i, j) => j * nx + i, ci = x => clamp(Math.round((x - x0) / cs), 0, nx - 1), cj = z => clamp(Math.round((z - z0) / cs), 0, nz - 1);
    const grid = new Uint8Array(nx * nz); for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) grid[id(i, j)] = blocked(x0 + i * cs, z0 + j * cs) ? 1 : 0;
    let s0 = id(ci(from.x), cj(from.z)), g0 = id(ci(to.x), cj(to.z));
    // 目标格子被家具占着：换成离它最近的空格
    const near = k0 => { if (!blocked(x0 + (k0 % nx) * cs, z0 + Math.floor(k0 / nx) * cs)) return k0; let best = k0, bd = 1e9; const i0 = k0 % nx, j0 = Math.floor(k0 / nx);
      for (let dj = -6; dj <= 6; dj++) for (let di = -6; di <= 6; di++) { const i = i0 + di, j = j0 + dj; if (i < 0 || j < 0 || i >= nx || j >= nz || grid[id(i, j)]) continue; const d = di * di + dj * dj; if (d < bd) { bd = d; best = id(i, j); } } return best; };
    const goalFree = !blocked(to.x, to.z);
    g0 = near(g0); s0 = near(s0);
    const dist = new Float32Array(nx * nz).fill(1e9), prev = new Int32Array(nx * nz).fill(-1), done = new Uint8Array(nx * nz);
    const gi = g0 % nx, gj = Math.floor(g0 / nx);
    const h = k => { const dx = Math.abs((k % nx) - gi), dz = Math.abs(Math.floor(k / nx) - gj); return Math.max(dx, dz) + 0.414 * Math.min(dx, dz); };
    // 二叉堆（f = g + h）
    const hk = [], hf = [];
    const push = (k, f) => { let i = hk.length; hk.push(k); hf.push(f); while (i > 0) { const p = (i - 1) >> 1; if (hf[p] <= hf[i]) break; [hk[p], hk[i]] = [hk[i], hk[p]]; [hf[p], hf[i]] = [hf[i], hf[p]]; i = p; } };
    const pop = () => { const top = hk[0], lk = hk.pop(), lf = hf.pop(); if (hk.length) { hk[0] = lk; hf[0] = lf; let i = 0; for (;;) { const l = i * 2 + 1, r = l + 1; let m = i; if (l < hk.length && hf[l] < hf[m]) m = l; if (r < hk.length && hf[r] < hf[m]) m = r; if (m === i) break; [hk[m], hk[i]] = [hk[i], hk[m]]; [hf[m], hf[i]] = [hf[i], hf[m]]; i = m; } } return top; };
    dist[s0] = 0; push(s0, h(s0));
    const NB = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];
    while (hk.length) {
      const c = pop(); if (done[c]) continue; done[c] = 1; if (c === g0) break;
      const ci0 = c % nx, cj0 = Math.floor(c / nx);
      for (const [di, dj, w] of NB) {
        const i = ci0 + di, j = cj0 + dj; if (i < 0 || j < 0 || i >= nx || j >= nz) continue;
        const k = id(i, j); if (grid[k] || done[k]) continue;
        if (di && dj && (grid[id(ci0 + di, cj0)] || grid[id(ci0, cj0 + dj)])) continue;    // 不斜穿墙角
        const nd = dist[c] + w; if (nd < dist[k]) { dist[k] = nd; prev[k] = c; push(k, nd + h(k)); }
      }
    }
    if (prev[g0] < 0 && g0 !== s0) { if (window.__m6ev) window.__m6ev.push({ t: performance.now() / 1000, e: 'route fail ' + [from.x, from.z, to.x, to.z].map(v => v.toFixed(2)) }); return [[to.x, to.z]]; }
    const pts = []; for (let k = g0; k >= 0 && k !== s0; k = prev[k]) pts.push([x0 + (k % nx) * cs, z0 + Math.floor(k / nx) * cs]);
    pts.reverse();
    const los = (a, b) => { const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.05); for (let k = 1; k < n; k++) { const t = k / n; if (blocked(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)) return false; } return true; };
    const out = []; let cur = [from.x, from.z];
    for (let k = 0; k < pts.length; k++) { if (k === pts.length - 1 || !los(cur, pts[k + 1])) { out.push(pts[k]); cur = pts[k]; } }
    // 终点：目标本身空着、又能直线走到，就走到精确的位置
    if (goalFree && (!out.length || los(out.length > 1 ? out[out.length - 2] : [from.x, from.z], [to.x, to.z]))) { if (out.length) out[out.length - 1] = [to.x, to.z]; else out.push([to.x, to.z]); }
    else if (goalFree) out.push([to.x, to.z]);
    if (!out.length) out.push([to.x, to.z]);
    return out;
  }
  const go = (a, x, z, sp = 1.2) => a.walkPath(route(a.pos, { x, z }), sp);
  L.m6.route = route;

  // ---------------------------------------------------------------- UI：录音机波形、读灯条、节奏
  const wave = document.createElement('div'); wave.className = 'wave';
  wave.innerHTML = '<div class="hd"><span>● REC</span><span class="cnt">000</span></div><canvas width="560" height="128"></canvas><div class="ft"></div>';
  L.ui.appendChild(wave);
  const wcv = wave.querySelector('canvas'), wg = wcv.getContext('2d'), wbuf = new Float32Array(280), wmark = new Uint8Array(280);
  let wpos = 0, wcnt = 0;
  const waveOn = (on, ft) => { wave.classList.toggle('on', !!on); if (ft != null) wave.querySelector('.ft').textContent = ft; };
  const rd = document.createElement('div'); rd.className = 'rd'; rd.innerHTML = '<i></i><i></i><i></i>'; L.ui.appendChild(rd);
  const rh = document.createElement('div'); rh.className = 'rh2'; rh.innerHTML = '<i></i><i></i><i class="l"></i>'; L.ui.appendChild(rh);
  const rainx = document.createElement('div'); rainx.className = 'rainx'; L.ui.appendChild(rainx);
  let sig = 0;            // 当前录到的“额外”信号（0..1）
  function waveTick(dt) {
    if (!wave.classList.contains('on')) return;
    const base = 0.06 + Math.random() * 0.05;
    const n = Math.max(1, Math.round(dt * 60));
    for (let k = 0; k < n; k++) { wbuf[wpos] = base * (Math.random() * 2 - 1) + sig * (Math.random() * 2 - 1) * 0.9; wmark[wpos] = W.mark ? 1 : 0; wpos = (wpos + 1) % wbuf.length; }
    sig *= Math.pow(0.04, dt);
    wcnt += dt * (W.recAt === 'table' || W.recording ? 1 : 0.0);
    wave.querySelector('.cnt').textContent = String(Math.floor(wcnt * 3)).padStart(3, '0');
    wave.querySelector('.hd b, .hd span').style.color = (W.recording || W.led > 0.5) && (L.t % 1 < 0.6) ? '#ff4a3a' : '#7a8a84';
    const w = wcv.width, hh = wcv.height; wg.clearRect(0, 0, w, hh);
    wg.strokeStyle = 'rgba(255,255,255,.12)'; wg.beginPath(); wg.moveTo(0, hh / 2); wg.lineTo(w, hh / 2); wg.stroke();
    for (let i = 0; i < wbuf.length; i++) { const k = (wpos + i) % wbuf.length; if (wmark[k]) { wg.fillStyle = 'rgba(255,190,110,.18)'; wg.fillRect(i * 2, 0, 2, hh); } }
    wg.strokeStyle = '#9fe0b8'; wg.lineWidth = 1.5; wg.beginPath();
    for (let i = 0; i < wbuf.length; i++) { const v = wbuf[(wpos + i) % wbuf.length]; const y = hh / 2 - v * hh * 0.48; i ? wg.lineTo(i * 2, y) : wg.moveTo(0, y); }
    wg.stroke();
  }
  L.m6.sig = v => { sig = Math.max(sig, v); };

  // ---------------------------------------------------------------- 状态 → 场景（每帧）
  const X = S.xmas;
  const recHome = { floor: [0.92, 0.0, 0.26, 0.5], table: [0.36, 0.556, 0.8, 0.35] };
  const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _q = new THREE.Quaternion();
  const sheetFloor = {};
  function placeRecorder() {
    const r = S.recorder; if (!r) return;
    if (W.recAt === 'mike' || W.recAt === 'joyce') {
      const a = W.recAt === 'mike' ? mike : joyce, hnd = handOf(a, 'Right');
      if (hnd) { hnd.getWorldPosition(_v); const yaw = a.root.rotation.y; r.position.set(_v.x + Math.sin(yaw) * 0.06, _v.y - 0.05, _v.z + Math.cos(yaw) * 0.06); r.rotation.set(0, yaw + Math.PI / 2, 0); }
      else { const yaw = a.root.rotation.y; r.position.set(a.pos.x + Math.sin(yaw) * 0.3 + Math.cos(yaw) * 0.18, a.pos.y + 0.95, a.pos.z + Math.cos(yaw) * 0.3 - Math.sin(yaw) * 0.18); r.rotation.set(0, yaw + Math.PI / 2, 0); }
    } else if (W.recAt === 'gone') { r.visible = false; return; }
    else { const h = recHome[W.recAt] || recHome.floor; r.position.set(h[0], h[1], h[2]); r.rotation.set(0, h[3], 0); }
    r.visible = true;
    if (S.recLed && S.recBox) { const b = S.recBox, yaw = r.rotation.y; _w.set(b.x * 0.3, b.y * 0.96, b.z * 0.42); S.recLed.position.set(r.position.x + _w.x * Math.cos(yaw) + _w.z * Math.sin(yaw), r.position.y + _w.y, r.position.z - _w.x * Math.sin(yaw) + _w.z * Math.cos(yaw)); }
  }
  function placeBoxes() {
    const b = S.boxes; if (!b) return;
    if (W.boxAt === 'joyce' || W.boxAt === 'mike') {
      const a = W.boxAt === 'mike' ? mike : joyce, l = handOf(a, 'Left'), r = handOf(a, 'Right'), yaw = a.root.rotation.y;
      if (l && r) { l.getWorldPosition(_v); r.getWorldPosition(_w); _v.add(_w).multiplyScalar(0.5); b.position.set(_v.x + Math.sin(yaw) * 0.12, _v.y - 0.16, _v.z + Math.cos(yaw) * 0.12); }
      else b.position.set(a.pos.x + Math.sin(yaw) * 0.38, a.pos.y + 0.78, a.pos.z + Math.cos(yaw) * 0.38);
      b.rotation.set(0, yaw, 0);
    } else { b.position.set(6.75, 0.762, 3.75); b.rotation.set(0, 0.2, 0); }
  }
  function placeChair() {
    const c = S.sideChair; if (!c) return;
    if (W.chairAt === 'door') { c.position.set(8.55, 0, 3.98); c.rotation.set(0, -2.2, 0.0); }
    else if (W.chairAt === 'moved') { c.position.set(8.12, 0, 5.06); c.rotation.set(0, -0.3, 0); }
  }
  function resetSheets(allPlaced) {
    for (const [ch, m] of Object.entries(S.letters)) {
      const h = m.userData.home; m.visible = true;
      if (!allPlaced && 'XYZ'.includes(ch) && !W.placed[ch]) {
        const k = 'XYZ'.indexOf(ch); m.position.set(2.08 + k * 0.32, 0.432 + k * 0.002, 1.74 + (k - 1) * 0.04); m.rotation.set(-Math.PI / 2, 0, 0.12 * (k - 1));
      } else { m.position.set(h.x, h.y, h.z); m.rotation.set(0, 0, h.rz); }
    }
  }
  function looseBulb(on) {
    const i = X.loose, b = X.bulbs[i], m4 = new THREE.Matrix4();
    if (on) { _q.setFromEuler(new THREE.Euler(0.4, 0, 2.6)); m4.compose(b.clip.clone().add(V(0.03, -0.17, 0.05)), _q, V(1, 1, 1)); }
    else { _q.setFromUnitVectors(V(0, -1, 0), b.dir); m4.compose(b.p, _q, V(1, 1, 1)); }
    X.bulbMesh.setMatrixAt(i, m4); X.sockMesh.setMatrixAt(i, m4); X.bulbMesh.instanceMatrix.needsUpdate = true; X.sockMesh.instanceMatrix.needsUpdate = true;
  }
  L.dynSolids = () => {
    const a = [];
    if (W.door < 0.4) a.push([4.0, 5.85, 5.05, 6.2]); else if (W.door > 0.8) a.push([4.88, 5.02, 5.06, 6.0]);
    if (W.sd < 0.35) a.push([8.98, 3.55, 9.2, 4.4]); else a.push([9.15, 4.38, 9.95, 4.8]);
    if (W.chairAt === 'door') a.push([8.3, 3.73, 8.8, 4.23]); else if (W.chairAt === 'moved') a.push([7.9, 4.84, 8.34, 5.28]);
    return a;
  };
  // 厨房里壳子自带的三把椅子也挡人
  S.solids.push([6.0, 3.68, 6.44, 4.12], [7.56, 3.68, 8.0, 4.12], [7.12, 4.44, 7.58, 4.92]);
  // ---------------------------------------------------------------- 第三人称镜头（levelkit 的过肩镜头 + 认得矮家具：镜头高过沙发 / 桌子时不被它们推近）
  const tp = { dist: 1.75, cur: null }, solidH = new Map();
  // 矮家具的高度：壳子里合并掉的家具按占地查表，道具 / JS 家具按包围盒；墙、柜子、冰箱都当整面墙
  const LOW = [[[1.85, 1.48, 2.95, 2.02], 0.46], [[6.3, 3.4, 7.7, 4.4], 0.8], [[6.0, 3.68, 6.44, 4.12], 0.95], [[7.56, 3.68, 8.0, 4.12], 0.95], [[7.12, 4.44, 7.58, 4.92], 0.95],
    [[0.48, 3.25, 1.22, 4.05], 1.02], [[-2.98, 3.05, -1.92, 5.08], 0.64], [[-1.55, 5.4, -0.25, 5.95], 0.8], [[-1.5, 3.0, -0.55, 3.5], 1.02],
    [[10.66, 2.52, 11.14, 3.0], 0.92], [[9.38, 2.43, 9.84, 2.77], 0.3], [[12.7, 0.1, 14.5, 4.3], 1.4]];
  let propBoxes = null;
  const heightOf = s => {
    let h = solidH.get(s); if (h != null) return h;
    h = 9;
    const low = LOW.find(([b]) => b.every((v, k) => Math.abs(v - s[k]) < 0.06));
    if (low) h = low[1];
    else if (s[2] - s[0] > 0.26 && s[3] - s[1] > 0.26 && s[1] > 0.05) {
      const propBoxes = S.propBoxes || [];
      let top = -1;
      for (const b of propBoxes) if (b.max.x > s[0] + 0.03 && b.min.x < s[2] - 0.03 && b.max.z > s[1] + 0.03 && b.min.z < s[3] - 0.03) top = Math.max(top, b.max.y);
      if (top > 0 && top < 1.35) h = top + 0.05;
    }
    solidH.set(s, h); return h;
  };
  const underCastObj = o => { for (let q = o; q; q = q.parent) if (L.cast.some(c => c.root === q)) return true; return false; };
  L.m6.solidH = () => S.solids.map(s => [s.map(v => +v.toFixed(2)), +heightOf(s).toFixed(2)]);
  const _pv = new THREE.Vector3();
  function tpCam(dt, cam, post) {
    const P = mike;
    state.pitch = clamp(state.pitch, -0.95, 0.55);
    const p = P.pos, inn = S.indoor(p.x, p.z, p.y + 1);
    tp.dist += ((inn ? 1.8 : 2.9) - tp.dist) * Math.min(1, dt * 2);
    const Hh = P.headH * 0.93, rx = Math.cos(state.yaw), rz = -Math.sin(state.yaw);
    let side = 0.36;
    for (const s of S.solids) { const x = p.x + rx * side, z = p.z + rz * side; if (x > s[0] - 0.16 && x < s[2] + 0.16 && z > s[1] - 0.16 && z < s[3] + 0.16 && p.y + Hh < heightOf(s) + 0.14) { side = 0.05; break; } }
    tp.side = tp.side == null || side < tp.side ? side : tp.side + (side - tp.side) * Math.min(1, dt * 5);
    side = tp.side;
    const pv = _pv.set(p.x + rx * side, p.y + Hh, p.z + rz * side);
    const cp = Math.cos(state.pitch), vx = -Math.sin(state.yaw) * cp, vy = Math.sin(state.pitch), vz = -Math.cos(state.yaw) * cp;
    const blockers = S.solids, dyn = L.dynSolids();
    let d = tp.dist;
    for (let k = 0; k < 14; k++) {
      let hit = false;
      for (const f of [1, 0.66, 0.33]) {
        const x = pv.x - vx * d * f, z = pv.z - vz * d * f, y = pv.y - vy * d * f;
        for (const s of blockers) if (x > s[0] - 0.14 && x < s[2] + 0.14 && z > s[1] - 0.14 && z < s[3] + 0.14 && y < heightOf(s) + 0.14) { hit = true; break; }
        if (!hit) for (const s of dyn) if (x > s[0] - 0.14 && x < s[2] + 0.14 && z > s[1] - 0.14 && z < s[3] + 0.14 && y < (s[2] - s[0] > 0.26 && s[3] - s[1] > 0.26 ? 1.05 : 9)) { hit = true; break; }
        if (!hit && inn !== S.indoor(x, z, p.y + 1)) hit = true;
        if (hit) break;
      }
      if (!hit) break; d *= 0.82;
    }
    tp.cur = tp.cur == null ? d : (d < tp.cur ? d : tp.cur + (d - tp.cur) * Math.min(1, dt * 3));
    let cy = pv.y - vy * tp.cur;
    if (inn) cy = Math.min(cy, S.ceilingAt(p.x, p.z) - 0.2);
    cy = Math.max(cy, 0.3);
    cam.position.set(pv.x - vx * tp.cur, cy, pv.z - vz * tp.cur);
    cam.up.set(0, 1, 0);
    cam.quaternion.setFromEuler(new THREE.Euler(state.pitch, state.yaw, 0, 'YXZ'));
    cam.fov += (fovOf(inn ? 30 : 30) - cam.fov) * Math.min(1, dt * 4); cam.updateProjectionMatrix();
    post.uniforms.uAperture.value += (0.05 - post.uniforms.uAperture.value) * Math.min(1, dt * 3);
    post.uniforms.uFocus.value = tp.cur + 0.3;
  }
  L.m6.tpCam = tpCam;
  L.m6.inSolid = (x, y, z) => S.solids.find(s => x > s[0] + 0.02 && x < s[2] - 0.02 && z > s[1] + 0.02 && z < s[3] - 0.02 && y < heightOf(s)) || null;
  // 事件时间线（测试里拿来对照卡顿）
  window.__m6ev = window.__m6ev || [];
  const evlog = e => { window.__m6ev.push({ t: +(performance.now() / 1000).toFixed(2), lvl: M, e }); if (window.__m6ev.length > 400) window.__m6ev.shift(); };
  L.m6.evlog = evlog;
  { const s0 = L.shot; L.shot = o => { evlog('shot ' + (L.phase || '') + ' mm' + (o.mm || ''));
    // 景深的弥散圈越大，后期每个像素的 16 点采样越散、越慢（UHD620 上光圈 1.4 的特写掉到 7–12 帧）：光圈封顶 0.32
    o = { ...o, ap: Math.min(o.ap ?? 0, 0.32) }; if (o.ap2 != null) o.ap2 = Math.min(o.ap2, 0.32);
    return s0(o); }; }
  // 墙上的开关（分隔墙西面、开口北边）
  {
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.12, 0.075), new THREE.MeshStandardMaterial({ color: 0xe8e0cc, roughness: 0.4 }));
    plate.position.set(5.134, 1.22, 0.92); S.scene.add(plate);
    const tog = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.03, 0.012), new THREE.MeshStandardMaterial({ color: 0xf0ead8, roughness: 0.35 }));
    tog.position.set(5.122, 1.235, 0.92); tog.userData.dyn = true; S.scene.add(tog); S.toggle = tog;
  }
  // 地上的延长线：从餐桌下的插座绕过餐椅，经过开口，一直到北墙脚的录音机
  {
    const pts = [V(6.2, 0.01, 0.62), V(6.05, 0.01, 2.4), V(5.6, 0.01, 2.9), V(4.2, 0.01, 2.75), V(3.2, 0.01, 2.35), V(1.4, 0.01, 1.3), V(1.05, 0.01, 0.5), V(0.95, 0.01, 0.3)];
    const cord = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 120, 0.005, 5, false), new THREE.MeshStandardMaterial({ color: 0x8a7a5a, roughness: 0.6 }));
    cord.userData.dyn = true; cord.castShadow = false; S.scene.add(cord);
  }

  const litFix = S.fixtures.filter(f => f.zone === 'lit');
  // 乔伊斯手里攥着的一截灯线扣（廊外那一段）
  const clip = new THREE.Group(); clip.visible = false; clip.userData.dyn = true; S.scene.add(clip);
  {
    const gm = new THREE.MeshStandardMaterial({ color: 0x173a20, roughness: 0.45 });
    const sock = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.01, 0.026, 10), gm); clip.add(sock);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.014, 10, 8), new THREE.MeshStandardMaterial({ color: 0xff3a20, roughness: 0.15, transparent: false, emissive: 0x400800, emissiveIntensity: 0.4 })); bulb.scale.y = 1.6; bulb.position.y = -0.03; clip.add(bulb);
    const wp = [V(0, 0.012, 0), V(0.03, 0.04, 0.01), V(0.07, 0.03, -0.02), V(0.11, -0.04, 0.0), V(0.12, -0.14, 0.03)];
    clip.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(wp), 20, 0.0032, 5, false), gm));
    clip.traverse(m => { if (m.isMesh) m.castShadow = true; });
  }
  function placeClip() {
    if (!clip.visible) return;
    const h = handOf(joyce, 'Right'); if (!h) return;
    h.getWorldPosition(_v); clip.position.set(_v.x, _v.y - 0.02, _v.z); clip.rotation.set(0.3, joyce.root.rotation.y, 0.2 + (clip.userData.rz || 0));
  }
  let xPhase = 0;
  function update(dt) {
    { const now = performance.now(); if (W._lf && now - W._lf > 100 && L.warmed && L.m6.evlog) L.m6.evlog('long frame ' + Math.round(now - W._lf) + 'ms ' + L.phase + (L.inCine ? ' cine' : '')); W._lf = now; }
    S.update(dt, L.t);
    S.frontDoor.rotation.y = -W.door * 1.5;
    S.backDoor.rotation.y = -W.sd * 1.9 + (W.rattle > 0 ? Math.sin(L.t * 70) * 0.012 * W.rattle : 0);
    if (W.rattle > 0) W.rattle = Math.max(0, W.rattle - dt * 2.5);
    // ---- 灯
    W.gm += (W.gmT - W.gm) * Math.min(1, dt * W.gmRate);
    let gm = W.gm;
    if (W.flick) { xPhase -= dt; if (xPhase <= 0) { W.flickOn = !W.flickOn; xPhase = W.flickOn ? 0.05 + Math.random() * 0.35 : 0.04 + Math.random() * 0.22; if (W.flickOn) fx.tick(0.6); } gm = W.flickOn ? 0.85 : 0.04; }
    S.lm.main.value = gm;
    for (const f of litFix) { f.power = gm; f.lensGain = gm; }
    if (L.bake && L.bake.mats) for (const m of L.bake.mats) if (m.userData.em0 != null) m.emissiveIntensity = m.userData.em0 * gm;
    S.ambIn.hemi = 0.025 + 0.135 * gm;
    S.lightZone = gm > 0.3 ? 'lit' : 'dark';
    L.expoMul = lerp(1.75, 1, clamp(gm, 0, 1));
    // 彩灯
    const N = X.bulbs.length, t = L.t;
    if (W.xprog === 'glow') for (let i = 0; i < N; i++) X.target[i] = 0.3 + 0.07 * Math.sin(t * 1.1 + X.flick[i]) * Math.sin(t * 0.37 + X.flick[i] * 2.1);
    else if (W.xprog === 'sparse') for (let i = 0; i < N; i++) { const on = ((i * 7919) % 10) < 2; X.target[i] = on ? 0.09 + 0.06 * Math.max(0, Math.sin(t * 0.8 + X.flick[i])) : 0.0; }
    else if (W.xprog === 'off') X.target.fill(0);
    if (!W.looseFixed && X.loose != null) X.target[X.loose] = 0;
    let sum = 0, best = -1, bl = 0;
    for (let i = 0; i < N; i++) {
      const tg = X.target[i];
      X.level[i] += (tg - X.level[i]) * Math.min(1, dt * (tg > X.level[i] ? 45 : 16));
      sum += X.level[i]; if (X.bulbs[i].strand === 'wall' && X.level[i] > bl) { bl = X.level[i]; best = i; }
    }
    if (W.hl >= 0) X.level[W.hl] = Math.max(X.level[W.hl], 0.85 + 0.1 * Math.sin(t * 9));
    X.apply();
    const mean = sum / N;
    S.lm.xmas.value = mean * 1.55 * S.lm.K2;
    const f0 = X.fix[0];
    // 注意：levelkit 里 (f.I || 5) —— 强度写 0 会被当成 5，关灯一律写 1e-4
    if (best >= 0 && bl > 0.45) { const b = X.bulbs[best]; f0.pos.set(b.p.x, b.p.y - 0.05, 0.55); f0.color = b.col; f0.I = Math.max(1e-4, bl * 0.28 + (X.white[best] || 0) * 0.9); } else f0.I = 1e-4;
    for (let k = 1; k < X.fix.length; k++) X.fix[k].I = Math.max(1e-4, mean * 0.7);
    fx.hum(clamp(mean * 2.2, 0, 1));
    // ---- 道具
    placeRecorder(); placeBoxes(); placeClip();
    cfg.fillIn = lerp(0.17, 0.04, clamp(gm, 0, 1)); cfg.fillOut = 0.22;
    if (S.recLed) { W.led += ((W.recording || W.recAt === 'table' && W.recOn ? 1 : 0) - W.led) * Math.min(1, dt * 12); S.recLed.material.emissiveIntensity = W.led * 6; }
    fx.hiss(W.recAt === 'mike' || W.recording ? 1 : 0);
    waveTick(dt);
    // 录音机靠近灯墙最强点时，波形里浮出墙后的擦响
    if (W.recAt === 'mike' && W.phase6 === 'tape') {
      const p = mike.pos, d = Math.hypot(p.x - 0.55, p.z - 0.9);
      if (d < 1.0 && Math.random() < dt * 0.9) { sig = Math.max(sig, 0.45 * (1 - d)); }
      wave.querySelector('.ft').textContent = d < 1.0 ? '底噪里有一下低擦响……' : (Math.hypot(p.x - 4.45, p.z - 5.5) < 1.0 ? '门槛那边：雨声' : (Math.hypot(p.x - 5.7, p.z - 4.8) < 1.0 ? '电话边：干净的室内底噪' : '磁带底噪'));
    }
    if (L.m6.updateExtra) L.m6.updateExtra(dt);
  }

  // ---------------------------------------------------------------- 输入（m07 的节奏：按住 E）
  let eDown = 0, rhythmOn = false;
  function onKey(e) {
    if (rhythmOn && (e.code === 'KeyE' || e.code === 'KeyJ')) { if (!e.repeat && !eDown) { eDown = performance.now(); fx.click(); const i = W.rhythm.length; const d = rh.querySelectorAll('i')[i]; if (d) d.classList.add('on'); } return true; }
    return false;
  }
  function onKeyUp(e) {
    if (rhythmOn && (e.code === 'KeyE' || e.code === 'KeyJ') && eDown) { const ms = performance.now() - eDown; eDown = 0; W.rhythm.push(ms); }
  }

  // ---------------------------------------------------------------- 选字母的小面板（贴错的不收，贴对的留着）
  function pickLetter(slot) {
    document.exitPointerLock && document.exitPointerLock();
    const ov = L.el.ovl; ov.innerHTML = ''; ov.style.display = 'flex';
    const box = document.createElement('div'); box.className = 'pick';
    box.innerHTML = `<h3>这一格（${slot === 'X' ? 'W 后面' : slot === 'Y' ? 'X 后面' : '最后一格'}）贴哪一张？</h3><div class="row"></div><p></p>`;
    ov.appendChild(box);
    const row = box.querySelector('.row'), msg = box.querySelector('p');
    const btns = {};
    for (const ch of ['Y', 'Z', 'X']) { const d = document.createElement('div'); d.textContent = ch; if (W.placed[ch]) d.classList.add('used'); row.appendChild(d); btns[ch] = d; }
    L.m6.pickXY = ch => { const r = btns[ch].getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
    L.m6.pickSlot = slot;
    return new Promise(res => {
      const close = v => { ov.style.display = 'none'; ov.innerHTML = ''; L.m6.pickXY = null; res(v); };
      for (const [ch, d] of Object.entries(btns)) d.onclick = () => {
        if (ch === slot) { au().ev.papers(); close(ch); }
        else { msg.textContent = `乔伊斯：那格不是 ${ch}。按字母顺序，${slot} 在这儿。`; fx.slide(); d.style.outline = '3px solid #c0402a'; setTimeout(() => { d.style.outline = ''; }, 700); }
      };
      L.m6.pickCancel = () => close(null);
    });
  }

  // ---------------------------------------------------------------- 灯光状态
  const lights = (mode, rate = 3) => {
    W.gmRate = rate;
    if (mode === 'lit') { W.gmT = 1; W.xprog = 'glow'; }
    else if (mode === 'dark') { W.gmT = 0.045; W.xprog = 'sparse'; }
    else if (mode === 'black') { W.gmT = 0.035; W.xprog = 'off'; }
    else if (mode === 'manual') { W.gmT = 0.035; W.xprog = 'manual'; }
  };
  const bulbOf = ch => X.letterBulb[ch];
  // 一颗灯：亮 sec 秒（level），带“嗒”
  async function flash(ch, sec, level = 1) { const i = bulbOf(ch); X.target[i] = level; fx.tick(1); L.shake = Math.max(L.shake, 0.004); await L.wait(sec); X.target[i] = 0; }

  // =====================================================================
  //  setup：每个检查点的初始状态
  // =====================================================================
  function setup(cp) {
    reset();
    L.cp = cp || cfg.firstCp; cp = L.cp;
    mike.release(); joyce.release(); mike.overlay(null); joyce.overlay(null);
    mike.show(true); joyce.show(true);
    L.mode = 'walk'; L.camMode = 'cine'; L.shots = null; L.ply.camCur = null; L.customCam = null; L.noRun = false; L.canMove = false;
    api.camera.position.set(2.6, 1.5, 4.3); api.camera.up.set(0, 1, 0); api.camera.lookAt(2.4, 1.3, 0.5);
    S.wallU.uBulge.value.w = 0; S.wallU.uRipple.value.w = 0; S.wallU.uBlot.value.w = 0;
    X.white.fill(0); W.hl = -1; rhythmOn = false; clip.visible = false;
    S.volCar.visible = isM6 && cp === 'door'; S.volCar.position.x = 8.5; S.volCar.userData.tail.emissiveIntensity = 0; S.volCar.userData.head.emissiveIntensity = 0;
    S.lantern.visible = isM6 && cp === 'door'; S.lantern.position.set(5.5, 0.9, 17.6);
    S.joyceCar.userData.head.emissiveIntensity = 0; S.joyceCar.userData.tail.emissiveIntensity = 0;
    if (S.toggle) S.toggle.position.y = isM6 ? 1.235 : 1.205;
    rd.classList.remove('on'); rh.classList.remove('on'); waveOn(false, ''); rainx.style.opacity = '0';
    rd.querySelectorAll('i').forEach(i => { i.textContent = ''; i.classList.remove('ok'); });
    if (S.cup) { S.cup.position.set(S.cupHome.x, 0.556, S.cupHome.z); S.cup.rotation.set(0, 0.4, 0); }
    L.m6.updateExtra = null;
    if (isM6) {
      lights('lit', 50); W.gm = 1;
      looseBulb(true);
      if (cp === 'door') {
        mike.place(4.47, 7.7, Math.PI); joyce.place(4.3, 4.95, 0); W.boxAt = 'joyce'; W.recAt = 'floor';
      } else if (cp === 'tape') {
        W.boxAt = 'table'; W.recAt = 'floor'; mike.place(2.3, 2.6, Math.PI * 0.85); joyce.place(1.55, 1.55, Math.PI * 0.9);
      } else if (cp === 'letters') {
        W.boxAt = 'table'; W.recAt = 'joyce'; W.rec = { phone: true, door: true, wall: true }; mike.place(2.0, 2.55, Math.PI * 0.95); joyce.place(2.45, 2.35, Math.PI);
      } else if (cp === 'ready') {
        W.boxAt = 'table'; W.recAt = 'joyce'; W.rec = { phone: true, door: true, wall: true }; W.placed = { X: true, Y: true, Z: true }; W.looseFixed = true; W.chairAt = 'moved'; looseBulb(false);
        mike.place(7.5, 5.3, -Math.PI / 2); joyce.place(8.0, 4.4, -Math.PI / 2);
      }
      resetSheets(false);
    } else {
      W.boxAt = 'table'; W.placed = { X: true, Y: true, Z: true }; W.looseFixed = true; W.chairAt = 'moved'; looseBulb(false); resetSheets(true);
      lights('dark', 50); W.gm = 0.045; W.recAt = 'table'; W.recOn = true;
      if (cp === 'ask' || cp === 'run') { mike.place(1.55, 1.34, Math.PI); joyce.place(1.0, 1.33, Math.PI * 0.95); }
      if (cp === 'run') W.rhythmOk = true;
      if (cp === 'escape') { W.rhythmOk = true; W.quake = true; mike.place(1.55, 1.34, Math.PI * 0.9); joyce.place(1.0, 1.33, Math.PI * 0.8); S.cup.rotation.set(Math.PI / 2, 0.4, 0); S.cup.position.set(0.3, 0.6, 0.62); W.cupDown = true; }
      if (cp === 'porch') { W.sd = 1; W.recAt = 'mike'; W.outside = true; lights('lit', 50); W.gm = 1; mike.place(10.45, 3.25, Math.PI / 2); joyce.place(10.95, 3.95, -Math.PI / 2); }
    }
    placeChair(); placeRecorder(); placeBoxes();
    state.pitch = -0.1;
  }

  // =====================================================================
  //  m06 · 墙里的声音
  // =====================================================================
  async function runM06(cp) {
    if (cp === 'door') await m6door();
    if (cp === 'door' || cp === 'tape') await m6tape();
    if (cp !== 'ready') await m6letters();
    await m6ready();
    L.finish({ next: 'm07' });
  }
  async function boot(card) {
    au().fade('rain', 0.22, 2); au().fade('hvac', 0.06, 2);
    L.m6.evlog('boot ' + L.phase);
    L.fade(true, 0); await L.lmReady; L.m6.evlog('lmReady'); L.m6.solidH();
    // 黑场里先把几个主要方向都画一遍：第一次画到的东西（贴图上传、阴影、程序变体）都在黑场里付掉，淡入后不再卡
    {
      const cam = api.camera, cm = L.camMode, shots = L.shots; L.camMode = 'cine'; L.shots = null;
      const views = [[2.35, 1.5, 4.25, 4.4, 1.25, 6.1], [4.3, 1.52, 5.35, 6.8, 1.0, 17.8], [2.55, 1.45, 4.2, 2.55, 1.55, 0], [2.6, 1.3, 0.7, 2.6, 1.0, 5.5],
        [5.6, 1.6, 1.4, 9.0, 1.0, 4.0], [7.6, 1.5, 4.8, 5.5, 1.0, 0.5], [1.0, 1.5, 3.0, -1.5, 1.0, 4.8], [13.1, 1.32, 5.7, 10.2, 1.35, 3.55]];
      for (const v of views) { cam.position.set(v[0], v[1], v[2]); cam.up.set(0, 1, 0); cam.lookAt(v[3], v[4], v[5]); cam.fov = fovOf(24); cam.updateProjectionMatrix(); await L.wait(0.2); }
      L.camMode = cm; L.shots = shots;
      cam.position.set(2.6, 1.5, 4.3); cam.lookAt(2.4, 1.3, 0.5);
    }
    // 再画一秒多，阴影图 / 后期都稳定下来
    await L.wait(1.0); L.m6.evlog('prerender');
    if (card) { L.card(...card); setTimeout(() => L.cardOff(), 4200); }
    L.fade(false, 1400); L.m6.evlog('fade in');
  }
  const ctrl = (yaw) => { L.canMove = true; L.mode = 'walk'; L.camMode = 'custom'; L.customCam = tpCam; tp.cur = null; if (yaw != null) state.yaw = yaw; state.pitch = -0.12; };
  const yawTo = (a, x, z) => Math.atan2(-(x - a.pos.x), -(z - a.pos.z));

  // ---- 1. 玄关（混合）
  async function m6door() {
    L.phase = 'm06-1'; W.phase6 = 'door';
    await boot(['第二幕 · 灯墙', '墙里的声音', '拜尔斯家 · 1983 年 11 月 7 日（一）18:20']);
    joyce.overlay('tk_hold');
    await L.cine(async () => {
      L.caption('次日傍晚 · 11 月 7 日');
      // 玄关内固定广角：门开，乔伊斯捧着纸盒侧身让路
      au().ev.doorOpen();
      const dOpen = bg(L.tween(1.1, k => { W.door = k; }));
      await L.shot({ pos: V(2.35, 1.5, 4.25), look: V(4.4, 1.25, 6.1), mm: 22, dur: 1.4, ap: 0.1 });
      await dOpen;
      joyce.walkTo(3.75, 5.2, 0.9).then(() => joyce.face(4.5, 6.5));
      await mike.walkTo(4.47, 6.6, 1.15);
      L.captionOff();
      // 门闭合前：街对面最后一队志愿者把灯收进车
      await L.shot({ pos: V(5.25, 1.62, 7.95), look: V(7.2, 1.0, 18.0), mm: 40, dur: 0.1, ap: 0.3, focus: 10.5 });
      S.volCar.userData.tail.emissiveIntensity = 2.5; S.volCar.userData.head.emissiveIntensity = 3;
      await L.tween(2.2, k => { S.lantern.position.set(lerp(5.5, 7.6, k), 0.9 + Math.sin(k * 14) * 0.05, lerp(17.6, 18.2, k)); });
      S.lantern.visible = false; au().ev.carDoor(); await L.wait(0.5); au().ev.engineStart && au().ev.engineStart();
      bg(L.tween(3.5, k => { S.volCar.position.x = lerp(8.5, 30, k * k); }, x => x));
      await mike.walkTo(4.47, 5.35, 1.1);
      // 落到肩后
      await L.shot({ pos: V(2.75, 1.5, 3.75), look: () => mike.head(V()).lerp(joyce.head(V()), 0.5), mm: 38, dur: 0.1, ap: 0.3 });
      au().ev.doorShut(); bg(L.tween(0.7, k => { W.door = 1 - k; }));
      await L.say('麦克', '白天他们沿小溪找出两公里。回来的人都说没见着他。');
      await L.shot({ pos: () => joyce.head(V()).add(V(-0.3, 0.28, -0.42)), look: head(mike), mm: 45, dur: 0.1, ap: 0.5 });
      await L.say('乔伊斯', '回来的人没见着。下午两点十六，我在这面墙听见他说‘妈’。');
    });
    S.volCar.visible = false;
    ctrl(yawTo(mike, joyce.pos.x, joyce.pos.z));
    L.objective('帮乔伊斯把纸盒放到餐桌上');
    L.hint('WASD 走 · 鼠标看 · 对着东西按 E');
    setTimeout(() => L.hint(''), 5000);
    L.addInteract({ pos: () => joyce.pos.clone(), r: 1.6, cone: 1.2, label: '接过纸盒', on: () => W.boxAt === 'joyce', use: () => { W.boxAt = 'mike'; joyce.overlay(null); mike.overlay('tk_hold'); au().ev.papers(); L.objective('把纸盒放到餐桌上（厨房）'); joyce.lookAt(head(mike), { hold: 1.5 }); go(joyce, 6.15, 2.85, 1.1).then(() => joyce.face(6.8, 3.8)); } });
    L.addInteract({ pos: V(6.9, 0.8, 3.45), r: 1.5, cone: 1.2, label: '把纸盒放到桌上', on: () => W.boxAt === 'mike', use: () => { W.boxAt = 'table'; mike.overlay(null); au().ev.drag(); } });
    await L.until(() => W.boxAt === 'table');
    L.clearInteract(); L.objective('');
    await L.wait(0.3);
    await L.cine(async () => {
      if (joyce.pos.distanceTo(V(6.15, 0, 2.85)) > 0.3) joyce.place(6.15, 2.85);
      joyce.face(6.8, 3.8);
      // 镜头随灯线绕过空着的餐椅，停在墙脚的小录音机
      await L.shot({ pos: V(6.75, 0.8, 3.05), pos2: V(1.25, 0.62, 1.55), look: V(6.22, 0.48, 3.9), look2: V(0.92, 0.07, 0.26), mm: 28, mm2: 40, dur: 5.0, ap: 0.3, ap2: 0.9, focus: 1.4, focus2: 1.35 });
      await L.shot({ pos: V(1.35, 0.32, 0.95), look: V(0.92, 0.07, 0.26), mm: 60, dur: 1.4, ap: 1.4, focus: 0.82 });
      mike.place(mike.pos.x, mike.pos.z); mike.face(joyce.pos.x, joyce.pos.z);
      await L.shot({ pos: V(6.0, 1.42, 2.15), look: head(mike), mm: 45, dur: 0.1, ap: 0.5 });
      await L.say('麦克', '我们昨晚给警局打电话之前也听到过。有可能是电话线。');
      await L.shot({ pos: V(7.05, 1.42, 2.2), look: head(joyce), mm: 50, dur: 0.1, ap: 0.5 });
      await L.say('乔伊斯', '所以我想再听一次。你站过来。');
    });
    go(joyce, 1.55, 1.55, 1.2).then(() => joyce.face(0.6, 0.2));
  }

  // ---- 2. 拿着录音机听三处（可玩）
  async function m6tape() {
    L.phase = 'm06-2'; W.phase6 = 'tape';
    if (L.cp === 'tape') { await boot(null); }
    ctrl(yawTo(mike, 0.92, 0.26));
    const spots = {
      phone: { p: V(5.68, 1.2, 4.82), r: 0.95, label: '按下录音 · 电话边', name: '电话边' },
      door: { p: V(4.45, 1.2, 5.55), r: 0.9, label: '按下录音 · 门边', name: '门边' },
      wall: { p: V(0.62, 1.2, 0.95), r: 1.0, label: '按下录音 · 内墙旧插座', name: '内墙' },
    };
    const obj = () => L.objective('拿着录音机，依次听三处：' + ['phone', 'door', 'wall'].map(k => (W.rec[k] ? '✓' : '·') + spots[k].name).join('　') + '<br><span style="font-size:12px;color:#9fb0aa">走到那里按 E 录一段，看波形</span>');
    L.objective('拿起墙脚的录音机');
    L.addInteract({ pos: V(0.92, 0.3, 0.26), r: 1.5, cone: 1.3, label: '拿起录音机', on: () => W.recAt === 'floor', use: async () => { mike.play('pickup'); await L.wait(0.7); W.recAt = 'mike'; mike.overlay('flashlight'); fx.click(); waveOn(true, '磁带底噪'); obj(); } });
    for (const [k, s] of Object.entries(spots)) {
      L.addInteract({ pos: s.p, r: s.r, cone: 3.2, label: () => (W.rec[k] ? '再录一段 · ' : '按下录音 · ') + s.name, on: () => W.recAt === 'mike' && !W.recording, use: async () => {
        W.recording = k; au().ev.recorder(true); W.mark = 1;
        if (k === 'phone') { await L.wait(2.4); }
        else if (k === 'door') { fx.rain(); au().fade('rain', 0.45, 0.4); sig = 0.22; await L.wait(0.8); fx.rain(); sig = 0.2; await L.wait(1.6); au().fade('rain', 0.22, 1.5); }
        else { await L.wait(0.9); fx.scrape(1); sig = 0.95; L.shake = Math.max(L.shake, 0.01); await L.wait(1.5); }
        W.mark = 0; au().ev.recorder(false); W.recording = null; W.rec[k] = true; obj();
        if (k === 'phone') L.hintFlash('电话边：只有干净的室内底噪', 3);
        if (k === 'door') L.hintFlash('门边：雨刷过门槛', 3);
        if (k === 'wall') L.hintFlash('内墙：平直的底噪里，浮出一声低擦响', 3.5);
      } });
    }
    await L.until(() => W.rec.phone && W.rec.door && W.rec.wall && !W.recording);
    L.clearInteract(); L.objective(''); await L.wait(0.6);
    await L.cine(async () => {
      // 横移贴墙中景 → 录音机特写；乔伊斯伸手摸墙
      mike.place(1.12, 1.38); mike.faceYaw(Math.PI);
      joyce.place(0.72, 1.3); joyce.face(0.4, 0.1);
      await L.shot({ pos: V(2.35, 1.35, 1.75), pos2: V(1.95, 1.3, 1.55), look: V(0.75, 1.25, 0.2), mm: 35, dur: 2.0, ap: 0.4 });
      joyce.play('opendoor'); await L.wait(1.1);
      // 录音机特写：拿在麦克手里，红键 + 转着的磁带
      await L.shot({ pos: V(1.62, 1.22, 0.95), look: () => S.recorder.getWorldPosition(V()).add(V(0, 0.05, 0)), mm: 35, dur: 0.1, ap: 0.45 });
      fx.scrape(0.6); sig = 0.7;
      await L.say('麦克', '就在这儿。离开这块墙就听不见。');
      await L.shot({ pos: V(1.6, 1.45, 2.0), look: () => joyce.head(V()), mm: 50, dur: 0.1, ap: 0.6 });
      await L.say('乔伊斯', '中午也是。电视那头没动静，墙上的小灯倒亮了。');
      await L.shot({ pos: off(joyce, 0.35, 0.05, 0.62), look: head(mike), mm: 50, dur: 0.1, ap: 0.5 });
      await L.say('麦克', '你想用灯让他告诉你字？');
      await L.shot({ pos: off(mike, -0.32, 0.04, 0.62), look: head(joyce), mm: 50, dur: 0.1, ap: 0.5 });
      await L.say('乔伊斯', '一盏灯一个字母。他说不出来，手也许还能碰到什么。');
      // 录音机交给乔伊斯
      W.recAt = 'joyce'; mike.overlay(null); waveOn(false);
    });
  }

  // ---- 3. 字母、灯扣、椅子（可玩）
  async function m6letters() {
    L.phase = 'm06-3'; W.phase6 = 'letters';
    if (L.cp === 'letters') await boot(null);
    joyce.place(2.45, 2.35); joyce.faceYaw(Math.PI);
    await L.cine(async () => {
      // 桌面俯拍：乔伊斯把一叠手写字母依次摊开，镜头升到两人同框
      const shs = ['X', 'Y', 'Z'].map(c => S.letters[c]);
      shs.forEach(m => { m.position.set(2.4, 0.432, 1.75); });
      await L.shot({ pos: V(2.4, 1.95, 2.18), look: V(2.4, 0.42, 1.74), mm: 30, dur: 0.6, ap: 0.2 });
      for (let k = 0; k < 3; k++) { fx.slide(); const m = shs[k], tx = 2.08 + k * 0.32; await L.tween(0.45, e => { m.position.x = lerp(2.4, tx, e); m.position.z = lerp(1.75, 1.74 + (k - 1) * 0.04, e); m.position.y = 0.432 + k * 0.002; m.rotation.z = 0.12 * (k - 1) * e; }); }
      await L.shot({ pos: V(2.4, 1.95, 2.18), pos2: V(3.55, 1.55, 3.35), look: V(2.4, 0.42, 1.74), look2: () => mike.head(V()).lerp(joyce.head(V()), 0.5), mm: 30, dur: 2.4, ap: 0.3 });
    });
    ctrl(yawTo(mike, 4.0, 0.2));
    const obj = () => L.objective(`贴好最后三张字母（R–Z 那一行的空位）${['X', 'Y', 'Z'].map(c => (W.placed[c] ? '✓' : '·') + c).join(' ')}<br>${W.looseFixed ? '✓' : '·'} 把松脱的那颗灯扣回金属环`);
    L.objective('拿起茶几上的三张字母');
    L.addInteract({ pos: V(2.4, 0.43, 1.75), r: 1.5, cone: 1.4, label: '拿起字母纸（X、Y、Z）', on: () => !W.sheetsHeld, use: () => { W.sheetsHeld = true; au().ev.papers(); for (const c of 'XYZ') S.letters[c].visible = false; obj(); } });
    for (const ch of ['X', 'Y', 'Z']) {
      const s = SLOT[ch];
      L.addInteract({ pos: V(s.x, 1.0, 0.0), r: 1.25, cone: 0.9, label: '贴字母 · 这一格', on: () => W.sheetsHeld && !W.placed[ch] && !W.picking, use: async () => {
        W.picking = true; W.hl = bulbOf(ch);
        const c = await pickLetter(ch);
        W.picking = false; W.hl = -1;
        if (!c) return;
        W.placed[c] = true; const m = S.letters[c], h = m.userData.home; m.visible = true;
        m.position.set(h.x, h.y - 0.05, h.z + 0.08); m.rotation.set(0, 0, h.rz + 0.15);
        await L.tween(0.35, e => { m.position.set(h.x, lerp(h.y - 0.05, h.y, e), lerp(h.z + 0.08, h.z, e)); m.rotation.z = lerp(h.rz + 0.15, h.rz, e); });
        bg(flash(ch, 0.5, 0.9)); obj();
      } });
    }
    L.addInteract({ pos: () => V(X.bulbs[X.loose].p.x, 1.0, 0.0), r: 1.3, cone: 0.9, label: '把松脱的灯扣回金属环', on: () => !W.looseFixed, use: async () => {
      W.hl = X.loose; fx.click(); looseBulb(false); W.looseFixed = true; await L.wait(0.15); fx.tick(1); X.level[X.loose] = 1; W.hl = -1; obj();
    } });
    // 互动热点和选中的灯泡同亮：靠近空位时，那颗灯亮起
    L.m6.updateExtra = () => {
      if (W.picking || !L.canMove) return;
      let hi = -1, bd = 1.3;
      if (W.sheetsHeld) for (const ch of ['X', 'Y', 'Z']) if (!W.placed[ch]) { const s = SLOT[ch], d = Math.hypot(mike.pos.x - s.x, mike.pos.z); if (d < bd) { bd = d; hi = bulbOf(ch); } }
      if (!W.looseFixed) { const b = X.bulbs[X.loose], d = Math.hypot(mike.pos.x - b.p.x, mike.pos.z); if (d < bd) { bd = d; hi = X.loose; } }
      W.hl = hi;
    };
    go(joyce, 1.62, 1.36, 1.0).then(() => joyce.face(2.6, 0.0));
    await L.until(() => W.placed.X && W.placed.Y && W.placed.Z && W.looseFixed);
    L.m6.updateExtra = null; W.hl = -1;
    L.clearInteract(); L.objective('');
    await L.say('麦克', '字母放在灯下面。暗了也能认出来。');
    // 椅子
    L.objective('帮乔伊斯挪开堵着侧门的椅子（厨房）');
    go(joyce, 8.05, 3.35, 1.25).then(() => { joyce.face(8.55, 3.98); joyce.play('opendoor'); });
    L.addInteract({ pos: V(8.55, 0.6, 3.98), r: 1.45, cone: 1.2, label: '扶住椅子另一头', on: () => W.chairAt === 'door', use: () => { W.chairAt = 'moving'; } });
    await L.until(() => W.chairAt === 'moving');
    L.clearInteract(); L.objective('');
    await L.cine(async () => {
      mike.place(8.75, 4.36); mike.face(8.55, 3.98); joyce.place(8.05, 3.35); joyce.face(8.55, 3.98);
      await L.shot({ pos: V(7.6, 1.7, 2.7), look: V(8.4, 0.65, 4.25), mm: 30, dur: 0.1, ap: 0.3 });
      au().ev.drag(); fx.slide();
      const c = S.sideChair;
      const mv = L.tween(1.8, e => { c.position.set(lerp(8.55, 8.12, e), 0, lerp(3.98, 5.06, e)); c.rotation.y = lerp(-2.2, -0.3, e); });
      joyce.walkPath([[8.3, 3.5], [8.3, 4.2]], 0.62);
      await L.say('乔伊斯', '好。椅子往里推。要出去，走侧门近。');
      await mv; W.chairAt = 'moved';
      await L.shot({ pos: V(7.45, 1.5, 3.15), look: head(mike), mm: 45, dur: 0.1, ap: 0.5 });
      mike.face(joyce.pos.x, joyce.pos.z);
      await L.say('麦克', '昨晚打地下城，他跟我约了一个信号。我想用那个。');
    });
  }

  // ---- 4. 关大灯、录音（演出）
  async function m6ready() {
    L.phase = 'm06-4';
    if (L.cp === 'ready') await boot(null);
    await L.cine(async () => {
      // 麦克去开关
      mike.place(5.75, 2.4); joyce.place(5.9, 3.0);
      await L.shot({ pos: V(2.9, 1.55, 3.3), look: V(5.0, 1.2, 1.1), mm: 30, dur: 0.1, ap: 0.2 });
      mike.walkPath([[5.0, 1.6], [4.86, 0.98]], 1.1).then(() => mike.faceYaw(Math.PI / 2 + Math.PI));
      go(joyce, 2.2, 2.35, 1.1);
      await L.wait(2.4);
      mike.face(5.2, 0.98); await L.wait(0.4);
      mike.play('opendoor'); await L.wait(0.55);
      fx.click(); S.toggle.position.y = 1.205;
      lights('dark', 9);
      await L.wait(1.4);
      // 灯墙正面中远景：墙上留下稀疏微光
      await L.shot({ pos: V(2.55, 1.35, 4.6), pos2: V(2.5, 1.38, 4.1), look: V(2.55, 1.55, 0.0), mm: 26, dur: 3.2, ap: 0.2 });
      // 乔伊斯摁下录音，红灯亮起，放到窗边侧桌上
      await joyce.walkPath(route(joyce.pos, { x: 0.82, z: 1.2 }), 1.0);
      joyce.face(0.36, 0.74);
      await L.shot({ pos: V(1.16, 0.98, 0.5), look: V(0.38, 0.62, 0.8), mm: 40, dur: 0.1, ap: 0.6 });
      au().ev.recorder(true); W.recOn = true; W.recording = 'table';
      joyce.play('pickup'); await L.wait(0.9); W.recAt = 'table'; W.recording = null;
      await L.wait(0.6);
      mike.walkPath(route(mike.pos, { x: 1.55, z: 1.34 }), 1.1).then(() => mike.faceYaw(Math.PI));
      joyce.walkPath(route(joyce.pos, { x: 1.0, z: 1.33 }), 0.8).then(() => joyce.faceYaw(Math.PI * 0.95));
      await L.shot({ pos: V(2.6, 1.3, 3.2), look: V(1.3, 1.3, 1.0), mm: 32, dur: 2.6, ap: 0.3 });
      // 她要开口，又把话咽了回去，等麦克准备好；两人各挪半步，给侧门让出直路 —— 缓推至两人侧脸
      await L.until(() => !mike.want && !joyce.want);
      bg(L.shot({ pos: V(2.62, 1.36, 1.28), pos2: V(2.3, 1.36, 1.28), look: () => joyce.head(V()).lerp(mike.head(V()), 0.45), mm: 40, mm2: 50, dur: 6.5, ap: 0.5, ap2: 0.8 }));
      await L.wait(1.0);
      await L.say('乔伊斯', '好。你问。别先告诉我他该怎么答。');
      await L.say('麦克', '他知道。那是他想出来的。');
      await L.wait(0.4);
    });
    // 窗上积雨的短叠化 → 18:35
    rainx.style.opacity = '1'; fx.rain(); au().fade('rain', 0.4, 0.8);
    L.fade(true, 900); await L.wait(1.1);
  }

  // =====================================================================
  //  m07 · RUN
  // =====================================================================
  async function runM07(cp) {
    if (cp === 'ask') await m7ask();
    if (cp === 'ask' || cp === 'run') await m7run();
    if (cp !== 'porch') await m7escape();
    await m7porch();
    try { localStorage.setItem('hawkins.m07', JSON.stringify({ code: true, run: true, tape: true, out: true, t: Date.now() })); } catch (e) { }
    L.finish({ next: 'm08' });
  }
  const custom = (pos, yaw0, pitch0, o = {}) => {
    L.canMove = true; L.mode = 'walk'; L.camMode = 'custom'; state.yaw = yaw0; state.pitch = pitch0;
    L.customCam = (dt, cam, post) => {
      state.yaw = clamp(angWrap(state.yaw - yaw0), -(o.yr || 0.7), o.yr || 0.7) + yaw0; state.pitch = clamp(state.pitch, pitch0 - (o.pr || 0.35), pitch0 + (o.pr || 0.35));
      const p = typeof pos === 'function' ? pos() : pos;
      const hx = Math.sin(L.t * 1.3) * 0.012 + Math.sin(L.t * 2.9) * 0.006, hy = Math.sin(L.t * 1.7 + 1) * 0.008;
      cam.position.set(p.x + hx, p.y + hy, p.z);
      cam.quaternion.setFromEuler(new THREE.Euler(state.pitch + hy * 0.4, state.yaw + hx * 0.5, (o.roll || 0) + Math.sin(L.t * 0.9) * 0.004, 'YXZ'));
      cam.fov += (fovOf(o.mm || 30) - cam.fov) * Math.min(1, dt * 4); cam.updateProjectionMatrix();
      post.uniforms.uAperture.value = o.ap ?? 0.15; post.uniforms.uFocus.value = o.focus || 2.2;
    };
  };

  // ---- 1. 问暗号（混合）
  async function m7ask() {
    L.phase = 'm07-1';
    mike.faceYaw(Math.PI); joyce.faceYaw(Math.PI * 0.95);
    await boot(['第二幕 · 灯墙', 'RUN', '拜尔斯家 · 11 月 7 日（一）18:35']);
    waveOn(true, '录音中 · 侧桌');
    const nb = X.bulbs[bulbOf(nearCh())].p;
    await L.cine(async () => {
      // 麦克右侧近景，沿他的视线滑到灯墙
      await L.shot({ pos: off(mike, 0.46, 0.0, -0.04), pos2: off(mike, 0.42, 0.06, 0.3), look: head(mike), look2: nb.clone().add(V(0, -0.05, 0)), mm: 45, mm2: 35, dur: 3.2, ap: 0.6, ap2: 0.25, focus2: 1.5 });
      await L.say('麦克', '威尔？轮到你守门的时候，我怎么知道门后是你？');
      // 乔伊斯抬到半途的手停住；整排灯先灭
      joyce.play('opendoor'); await L.wait(0.35); joyce.release();
      W.xprog = 'off'; W.gmT = 0.03; fx.tick(0.4); await L.wait(0.9);
      lights('manual');
      await L.shot({ pos: V(2.1, 1.34, 1.22), look: nb.clone().add(V(0, -0.08, 0)), mm: 50, dur: 0.1, ap: 0.5, focus: 1.35 });
      await rhythmFlash();
      await L.say('乔伊斯（极轻）', '他在回答吗？');
    });
    // 玩家确认三次闪光的长短（跟着节奏按）
    custom(() => mike.head(V()).add(V(0.3, 0.1, 0.45)), yawTo({ pos: V(1.85, 0, 1.79) }, nb.x, 0.0), -0.05, { mm: 34, yr: 0.5, pr: 0.25, focus: 1.7 });
    L.mode = 'seated';
    L.objective('跟着灯的节奏在掌心按一遍<br><span style="font-size:12px;color:#9fb0aa">按住 E：短、短、长</span>');
    L.hint('E 短按 = 短闪 · E 按住 = 长闪');
    for (let tries = 0; ; tries++) {
      W.rhythm = []; rhythmOn = true; rh.classList.add('on'); rh.querySelectorAll('i').forEach(i => i.classList.remove('on', 'bad'));
      await L.until(() => W.rhythm.length >= 3);
      rhythmOn = false;
      const ok = W.rhythm[0] < 420 && W.rhythm[1] < 420 && W.rhythm[2] > 480;
      W.rhythmMs = W.rhythm.slice();
      if (ok) break;
      rh.querySelectorAll('i').forEach((d, k) => { const want = k < 2 ? 'short' : 'long', got = W.rhythm[k] < 420 ? 'short' : W.rhythm[k] > 480 ? 'long' : '?'; if (want !== got) d.classList.add('bad'); });
      L.hintFlash(tries ? '不对 — 灯又闪了一遍：短、短、长' : '和灯的长短对不上。再看一遍', 3);
      await L.wait(1.2);
      await rhythmFlash();
    }
    L.hint(''); L.objective(''); fx.click();
    await L.wait(0.6); rh.classList.remove('on');
    W.rhythmOk = true;
    await L.cine(async () => {
      await L.shot({ pos: off(mike, 0.25, 0.08, -0.72), look: head(mike), mm: 40, dur: 0.1, ap: 0.5 });
      await L.say('麦克', '两短一长。我没把它教给别人。真的是他。');
    });
  }
  // 离麦克最近的那颗字母灯
  function nearCh() { const h = mike.head(V()); let best = 'R', bd = 1e9; for (const ch of Object.keys(X.letterBulb)) { const p = X.bulbs[X.letterBulb[ch]].p, d = (p.x - h.x) ** 2 + (p.y - h.y) ** 2; if (d < bd) { bd = d; best = ch; } } return best; }
  async function rhythmFlash() {
    // 最靠近麦克的那颗：快闪两次，第三次亮得更久；录音预览同步标三个声纹
    const i = bulbOf(nearCh());
    await L.wait(0.5);
    for (const d of [0.16, 0.16, 0.62]) { X.target[i] = 1; W.mark = 1; sig = 0.85; fx.tick(1.2); await L.wait(d); X.target[i] = 0; W.mark = 0; await L.wait(0.28); }
  }

  // ---- 2. 读灯（可玩）
  async function m7run() {
    L.phase = 'm07-2';
    if (L.cp === 'run') { await boot(null); waveOn(true, '录音中 · 侧桌'); lights('manual'); }
    lights('manual'); X.target.fill(0); W.gmT = 0.03;
    await L.cine(async () => {
      await L.shot({ pos: V(2.55, 1.6, 3.9), look: V(2.55, 1.6, 0), mm: 28, dur: 1.4, ap: 0.1 });
      joyce.walkTo(0.88, 1.2, 0.6).then(() => { joyce.face(0.6, 0.0); joyce.play('opendoor'); });
      await L.wait(0.6);
    });
    rd.classList.add('on'); const slots = rd.querySelectorAll('i');
    const camP = V(1.72, 1.52, 2.55);
    custom(camP, yawTo({ pos: camP }, 2.55, 0), -0.03, { mm: 30, yr: 0.85, pr: 0.32, focus: 2.4, ap: 0.12 });
    L.mode = 'seated';
    L.objective('跟着亮起的灯读字母<br><span style="font-size:12px;color:#9fb0aa">用鼠标把镜头对准亮着的那颗</span>');
    const seen = (ch) => { const s = SLOT[ch], p = V(s.x, s.y + 0.08, 0.02).project(api.camera); return Math.abs(p.x) < 0.3 && Math.abs(p.y) < 0.36 && p.z < 1; };
    L.m6.letterNDC = ch => { const s = SLOT[ch]; const p = V(s.x, s.y + 0.08, 0.02).project(api.camera); return [+p.x.toFixed(3), +p.y.toFixed(3)]; };
    const word = ['R', 'U', 'N'];
    for (let k = 0; k < 3; k++) {
      const ch = word[k], i = bulbOf(ch);
      W.reading = ch;
      for (let rep = 0; ; rep++) {
        X.target[i] = 1; fx.tick(1.3);
        if (ch === 'R') { fx.sole(); sig = 1; W.mark = 1; }
        if (ch === 'U') { fx.groan(1.6); bulge(); }
        if (ch === 'N') { X.white[i] = 0; bg(L.tween(1.6, e => { X.white[i] = e; X.target[i] = 1 + e * 1.4; })); fx.hum(1); }
        let look = 0, t = 0;
        await L.until(() => { const dt = L.dtLast || 0.016; t += dt; if (seen(ch)) look += dt; else look = Math.max(0, look - dt * 0.5); return look > 0.35 || t > 4.5; });
        W.mark = 0;
        if (look > 0.35) break;
        // 漏看：灯灭了再亮一次；已读的字母按原顺序留着
        X.target[i] = 0; X.white[i] = 0; L.hintFlash('漏看了一盏 — 它又亮了', 2.2); await L.wait(0.9);
      }
      slots[k].textContent = ch; slots[k].classList.add('ok'); W.read.push(ch); fx.click();
      if (ch === 'U') { await L.say('乔伊斯', '威尔，你那边有什么？'); }
      if (ch !== 'N') { await L.wait(0.5); X.target[i] = 0; await L.wait(0.45); }
    }
    W.reading = null;
    // N 几乎烧成白光 → 爆掉；三个字母留在一起
    await L.wait(1.2); fx.pop(); X.target[bulbOf('N')] = 0; X.white[bulbOf('N')] = 0; L.shake = 0.03;
    L.objective(''); await L.wait(1.4);
    // 黑斑在墙后浮了一下；杯子被震倒；门框短响；一道手臂长的波纹滚过墙面
    await L.cine(async () => {
      await L.shot({ pos: V(2.7, 1.45, 3.3), look: V(2.4, 1.6, 0), mm: 26, dur: 0.1, ap: 0.15 });
      fx.thump(); L.shake = 0.05;
      await L.tween(1.3, e => { S.wallU.uBlot.value.set(2.45 + Math.sin(e * 3) * 0.1, 1.6, 0.42, Math.sin(e * Math.PI) * 0.82); });
      S.wallU.uBlot.value.w = 0;
      fx.clink(); W.cupDown = true;
      await L.tween(0.5, e => { S.cup.rotation.set(e * Math.PI / 2, 0.4, 0); S.cup.position.set(S.cupHome.x + e * 0.06, 0.556 + Math.sin(e * Math.PI) * 0.03 + e * 0.04, S.cupHome.z); });
      fx.crack(); W.rattle = 1; L.shake = 0.03;
      await L.shot({ pos: V(3.4, 1.35, 2.3), look: V(1.4, 1.6, 0.0), mm: 28, dur: 0.1, ap: 0.2 });
      fx.groan(1.2);
      await L.tween(1.3, e => { S.wallU.uRipple.value.set(lerp(0.2, 5.0, e), 1.68, 0.36, 0.045 * Math.sin(e * Math.PI)); });
      S.wallU.uRipple.value.w = 0;
      await L.wait(0.5);
      W.quake = true;
      mike.face(joyce.pos.x, joyce.pos.z); joyce.face(mike.pos.x, mike.pos.z);
      await L.shot({ pos: () => joyce.head(V()).add(V(-0.45, 0.1, 0.2)), look: () => mike.head(V()), mm: 45, dur: 0.1, ap: 0.5 });
      await L.say('麦克', 'R、U、N。跑！');
      await L.shot({ pos: () => mike.head(V()).add(V(0.45, 0.1, 0.15)), look: head(joyce), mm: 50, dur: 0.1, ap: 0.5 });
      await L.say('乔伊斯', '他还在那边！');
      await L.shot({ pos: () => joyce.head(V()).add(V(-0.45, 0.1, 0.2)), look: head(mike), mm: 45, dur: 0.1, ap: 0.5 });
      await L.say('麦克', '他要我们先出去！');
    });
    rd.classList.remove('on');
  }
  function bulge() {
    const u = SLOT.U, b = S.wallU.uBulge.value;
    bg(L.tween(2.2, e => { const k = e < 0.25 ? e / 0.25 : 1 - (e - 0.25) / 0.75; b.set(u.x + 0.1 + Math.sin(e * 9) * 0.03, u.y + 0.16, 0.42, 0.14 * Math.max(0, k) * (1 + Math.sin(e * 23) * 0.12)); L.shake = Math.max(L.shake, 0.012 * k); }, x => x).then(() => { b.w = 0; }));
  }

  // ---- 3. 撤离（可玩）
  async function m7escape() {
    L.phase = 'm07-3'; W.escape = true;
    if (L.cp === 'escape') { await boot(null); waveOn(true, '录音中 · 侧桌'); }
    rd.classList.remove('on');
    ctrl(yawTo(mike, 5.2, 2.7));
    L.mode = 'walk';
    W.flick = true; W.xprog = 'off';
    L.objective('收起录音机，和乔伊斯从侧门（厨房）出去');
    L.hint('Shift 跑');
    setTimeout(() => L.hint(''), 3500);
    // 字母纸沿墙垂落（错开时间）
    const fall = ['B', 'F', 'K', 'O', 'S', 'W', 'H', 'L', 'P', 'Y', 'C', 'T'];
    fall.forEach((ch, k) => setTimeout(() => { if (!L.active || L.phase !== 'm07-3') return; const m = S.letters[ch], h = m.userData.home; fx.slide();
      L.tween(1.2 + (k % 3) * 0.3, e => { const y = lerp(h.y, 0.02, e * e); m.position.set(h.x + Math.sin(e * 5 + k) * 0.06, y, lerp(h.z, 0.12 + (k % 4) * 0.08, e)); m.rotation.set(-e * Math.PI / 2 * (y < 0.3 ? 1 : 0.4), 0, h.rz + Math.sin(e * 7) * 0.4); }, x => x).catch(() => {}); }, 600 + k * 650));
    // 乔伊斯先往侧门去
    let joyceState = 'toDoor';
    go(joyce, 8.45, 3.6, 1.6).then(() => { joyceState = 'atDoor'; joyce.face(mike.pos.x, mike.pos.z); });
    let warned = false, grabbed = false, t0 = L.t, pulled = false;
    L.addInteract({ pos: V(0.36, 0.6, 0.78), r: 1.4, cone: 1.2, label: '收起录音机', on: () => W.recAt === 'table', use: () => { W.recAt = 'mike'; mike.overlay('flashlight'); fx.click(); W.recOn = false; } });
    L.addInteract({ pos: V(4.47, 1.0, 5.85), r: 1.2, cone: 1.2, label: '前门（锁着）', on: () => true, use: () => L.hintFlash('前门上了插销 — 走侧门，厨房那边', 2.6) });
    L.addInteract({ pos: V(9.02, 1.0, 3.97), r: 1.3, cone: 1.3, label: '推开侧门', on: () => W.sd < 0.5 && joyceState === 'atDoor', use: async () => {
      mike.play('opendoor'); await L.wait(0.35); au().ev.doorOpen(); fx.crack();
      await L.tween(0.7, e => { W.sd = e; });
      joyceState = 'out';
      joyce.walkPath([[9.35, 3.97], [9.8, 3.8]], 1.3).then(() => { joyce.face(9.1, 4.2); joyce.play('opendoor'); });
    } });
    L.m6.updateExtra = dt => {
      // 录音机：玩家直接往门走，乔伊斯拎起来跟过去
      if (W.recAt === 'table' && !warned && (mike.pos.x > 3.6 || L.t - t0 > 6)) { warned = true; L.sayBg('乔伊斯', '录音机！在桌上！'); setTimeout(() => { if (L.phase === 'm07-3') L.sayBg('麦克', '拿它就走，别回灯墙那边！'); }, 2300); }
      if (W.recAt === 'table' && mike.pos.x > 5.4 && !grabbed && joyceState !== 'out') {
        grabbed = true; joyceState = 'fetch';
        go(joyce, 0.85, 1.25, 1.7).then(async () => { joyce.face(0.36, 0.74); joyce.play('pickup'); await L.wait(0.7); if (W.recAt === 'table') { W.recAt = 'joyce'; W.recOn = false; } return go(joyce, 8.45, 3.6, 1.7); }).then(() => { joyceState = 'atDoor'; joyce.face(mike.pos.x, mike.pos.z); }).catch(() => {});
      }
      // 别回灯墙那边
      if (mike.pos.z < 0.85 && mike.pos.x < 5 && mike.pos.x > 1.3 && !W.said.wall) { W.said.wall = true; L.sayBg('乔伊斯', '别靠墙！'); }
      // 门外：踏上廊板后反手扶住门边，等麦克
      if (joyceState === 'out' && mike.pos.x > 9.0 && !W.said.out) { W.said.out = true; L.sayBg('乔伊斯（门外）', '麦克，出来。看着我。'); }
      if (joyceState === 'out' && mike.pos.x > 9.55 && !W.said.safe) { W.said.safe = true; joyce.walkPath([[10.75, 3.75]], 1.2).then(() => joyce.face(9.3, 4.0)); }
      // 逗留：乔伊斯拉住麦克的袖子带到侧门
      if (!pulled && L.t - t0 > 32 && mike.pos.x < 8.3 && !L.inCine) { pulled = true; pull(); }
    };
    await L.until(() => W.said.safe && mike.pos.x > 10.15 && joyce.pos.x > 10.3 && !joyce.want);
    L.m6.updateExtra = null; L.clearInteract(); L.objective('');
    if (W.recAt === 'table') W.recAt = 'joyce';
  }
  async function pull() {
    L.canMove = false;
    await L.cine(async () => {
      await joyce.walkPath(route(joyce.pos, { x: mike.pos.x + 0.55, z: mike.pos.z + 0.1 }), 1.8);
      joyce.face(mike.pos.x, mike.pos.z); joyce.play('opendoor');
      await L.shot({ pos: off(mike, 0.6, 0.15, 1.1), look: () => joyce.head(V()).lerp(mike.head(V()), 0.5), mm: 32, dur: 0.1, ap: 0.3 });
      await L.say('乔伊斯', '麦克！走！');
      if (W.recAt === 'table') W.recAt = 'joyce';
      const p = route(mike.pos, { x: 8.55, z: 3.55 });
      joyce.walkPath(route(joyce.pos, { x: 8.45, z: 3.95 }), 1.6);
      await L.shot({ pos: V(6.2, 1.7, 1.6), look: () => mike.head(V()), mm: 26, dur: 0.1, ap: 0.2 });
      await mike.walkPath(p, 1.6);
    });
    mike.face(9.1, 3.97);
    ctrl(yawTo(mike, 9.1, 3.97));
  }

  // ---- 4. 廊外（演出）
  async function m7porch() {
    L.phase = 'm07-4';
    if (L.cp === 'porch') await boot(null);
    W.flick = false; lights('lit', 1.2); W.xprog = 'glow';
    for (const ch of Object.keys(S.letters)) { const m = S.letters[ch]; if (m.position.y < 0.5) m.visible = false; }   // 地上的字母纸看不见（侧廊上）
    await L.cine(async () => {
      if (W.recAt !== 'mike') { W.recAt = 'mike'; }
      mike.place(10.45, 3.25); mike.face(10.95, 3.95); joyce.place(10.95, 3.95); joyce.face(10.45, 3.25);
      S.scene.updateMatrixWorld(); placeRecorder();
      // 廊外两人中景，固定位置看屋里灯
      await L.shot({ pos: V(13.1, 1.32, 5.7), look: V(10.2, 1.35, 3.55), mm: 32, dur: 3.0, ap: 0.25 });
      au().fade('rain', 0.4, 1.5);
      await L.wait(0.6);
      // 乔伊斯抖了一下沾雨的电线扣，攥住让手停下来
      clip.visible = true; placeClip();
      joyce.lookAt(() => clip.getWorldPosition(V()), { hold: 2.2 });
      await L.shot({ pos: V(12.3, 1.35, 4.6), look: () => clip.getWorldPosition(V()).add(V(0, 0.15, 0)), mm: 45, dur: 1.2, ap: 0.3 });
      L.tween(0.5, e => { clip.userData.rz = Math.sin(e * 30) * 0.25 * (1 - e); }).catch(() => {});
      await L.wait(0.9);
      // 麦克把录音机倒回一小截，放出一组能数清长短的杂响
      await L.shot({ pos: off(mike, 0.45, -0.1, 0.4), look: () => S.recorder.getWorldPosition(V()), mm: 60, dur: 0.1, ap: 1.2 });
      waveOn(true, '回放');
      fx.rewind(1.0); await L.wait(1.1); fx.click();
      for (const d of [0.16, 0.16, 0.62]) { W.mark = 1; sig = 0.85; fx.tick(1.4); await L.wait(d); W.mark = 0; await L.wait(0.28); }
      fx.sole(); sig = 1; await L.wait(0.5);
      await L.shot({ pos: V(12.4, 1.45, 4.6), look: () => mike.head(V()).lerp(joyce.head(V()), 0.5), mm: 40, dur: 0.1, ap: 0.4 });
      await L.wait(0.9);
      await L.say('麦克', '他刚才有话只能说一次。他用那一次叫我们出去。');
      await L.shot({ pos: V(10.33, 1.45, 2.72), look: head(joyce), mm: 45, dur: 0.1, ap: 0.4 });
      await L.say('乔伊斯', '我现在去找霍普。我想听他对着这段录音说，那是风。');
      await L.shot({ pos: V(11.1, 1.6, 4.5), look: head(mike), mm: 45, dur: 0.1, ap: 0.4 });
      await L.say('麦克', '我和你去。');
      waveOn(false);
      // 乔伊斯走向外面停着的车，手在兜里握紧钥匙
      joyce.walkPath([[11.2, 3.5], [11.8, 3.5], [12.4, 2.6]], 1.25);
      setTimeout(() => { if (L.phase === 'm07-4') mike.walkPath([[11.1, 3.5], [11.8, 3.5], [12.2, 4.6]], 1.15); }, 700);
      await L.shot({ pos: V(10.0, 1.55, 3.3), look: V(12.55, 1.1, 2.95), mm: 30, dur: 3.2, ap: 0.2 });
      au().ev.keys(0.6); au().ev.carDoor();
      S.joyceCar.userData.head.emissiveIntensity = 3; S.joyceCar.userData.tail.emissiveIntensity = 2;
      await L.wait(0.6);
    });
    L.fade(true, 900); await L.wait(1.0);
  }

  L.dtLast = 0.016;
  Object.assign(L.m6, { W, lights, flash, bulge, X, S });
  { const f0 = L.frame; L.frame = dt => { L.dtLast = dt; f0(dt); }; }
  L.start(api.from || cfg.firstCp);
  return L;
}
