// tests/world_trace.js — 地图扩充用：把一关从头到尾「看」一遍（过场不跳过），每 0.1 秒记一次
//   摄像机位姿（位置 / 四元数 / fov / near / far / 是否在过场）、主角和所有 NPC、单车、汽车的位置。
//   结果写到 tools/world/traces/<关卡>-<mode>.json，供 tools/world/zones.js 算禁区、tests/world_probe.js 算过场可见性。
//   用法：URL=http://127.0.0.1:8081/?act1=m01 AP_MAX=900 [AP_SKIP=1] node C:\Users\pc\gta-pro.js world-trace-m01 tests\world_trace.js
//   AP_SKIP=1：和 autoplay 一样跳过场（只用来对照）；默认不跳，过场完整播放。
const fs = require('fs'), path = require('path');
const autoplay = require('./autoplay.js');
module.exports = async T => {
  await T.waitFor(`!!(window.__lvl && window.__lvl.cast && window.__lvl.api)`, 120000);
  const id = await T.ev(`window.__lvl.id`);
  await T.ev(`(() => { const L = window.__lvl, cam = L.api.camera; const R = window.__WT = { s: [], t0: performance.now() };
    const r2 = v => Math.round(v * 100) / 100, r4 = v => Math.round(v * 10000) / 10000;
    const rec = () => { try {
      const L2 = window.__lvl; if (!L2) return;
      const c = L2.api.camera, q = c.quaternion, p = c.position;
      const act = []; for (const a of L2.cast || []) { if (!a.root) continue; let v = true; for (let o = a.root; o; o = o.parent) if (!o.visible) { v = false; break; } if (!v) continue; act.push([a.name || a.key || '?', r2(a.root.position.x), r2(a.root.position.z), r2(a.root.position.y)]); }
      const veh = []; for (const b of L2.bikes || []) if (b && b.mesh && b.mesh.visible) veh.push(['bike', r2(b.x), r2(b.z)]);
      if (L2.myCar) veh.push(['car', r2(L2.myCar.x ?? L2.myCar.mesh?.position.x ?? 0), r2(L2.myCar.z ?? L2.myCar.mesh?.position.z ?? 0)]);
      R.s.push({ t: Math.round(performance.now() - R.t0), id: L2.id, ph: L2.phase, c: L2.inCine ? 1 : 0, sk: L2.skipping ? 1 : 0,
        p: [r2(p.x), r2(p.y), r2(p.z)], q: [r4(q.x), r4(q.y), r4(q.z), r4(q.w)], f: r2(c.fov), n: c.near, fa: c.far, asp: r2(c.aspect), a: act, v: veh });
    } catch (e) { (window.__WT.err = window.__WT.err || []).push(String(e).slice(0, 120)); } };
    // 每一帧都看：离上次记录 ≥ 50 ms，或者镜头这一帧跳了（切镜头）就记；定时器兜底（页面不出帧时）
    let lastT = -1e9; const lp = new cam.position.constructor(), lq = [0, 0, 0, 1];
    const frame = () => { if (R.stop) return; const L2 = window.__lvl; if (L2 && L2.api) { const c = L2.api.camera, now = performance.now(); const jump = c.position.distanceTo(lp) > 0.5 || Math.abs(c.quaternion.x * lq[0] + c.quaternion.y * lq[1] + c.quaternion.z * lq[2] + c.quaternion.w * lq[3]) < 0.9995; if (now - lastT >= 50 || jump) { rec(); lastT = now; lp.copy(c.position); lq[0] = c.quaternion.x; lq[1] = c.quaternion.y; lq[2] = c.quaternion.z; lq[3] = c.quaternion.w; } } requestAnimationFrame(frame); };
    requestAnimationFrame(frame);
    R.timer = setInterval(() => { if (performance.now() - lastT > 100) { rec(); lastT = performance.now(); } }, 100);
    return 1; })()`);
  const skipCine = process.env.AP_SKIP === '1';
  if (!skipCine) { const tap0 = T.tap.bind(T); T.tap = (k, ms) => k === 'Backspace' ? T.sleep(ms || 40) : tap0(k, ms); }
  try { await autoplay(T); } catch (e) { T.note({ apErr: String(e).slice(0, 200) }); }
  await T.ev(`(clearInterval(window.__WT.timer), window.__WT.stop = 1, 1)`);
  const n = await T.ev(`window.__WT.s.length`);
  const all = [];
  for (let i = 0; i < n; i += 1500) all.push(...await T.ev(`window.__WT.s.slice(${i}, ${i + 1500})`));
  const out = path.join(__dirname, '..', 'tools', 'world', 'traces');
  fs.mkdirSync(out, { recursive: true });
  const f = path.join(out, `${id}-${skipCine ? 'skip' : 'watch'}.json`);
  fs.writeFileSync(f, JSON.stringify({ id, url: process.env.URL, mode: skipCine ? 'skip' : 'watch', dt: 0.1, n: all.length, err: await T.ev(`window.__WT.err || []`), samples: all }));
  T.note({ trace: f, n: all.length, cine: all.filter(s => s.c).length });
};
