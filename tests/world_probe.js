// tests/world_probe.js — 远景「过场里看不看得见」：从录下来的每个过场机位，把场景照常渲染一遍拿深度，
//   再把远景物体按 id 上色、带深度测试画上去，读回像素 —— 出现过的 id 就是那个过场能拍到的，写进掩码。
//   掩码里的物体放进 game 层：只在非过场时显示（world-far.js 在 L.inCine 时把这一层藏起来）。
//   远景物体之间也会互相挡：A 挡住了 B，A 进了掩码、过场里被藏起来以后 B 就露出来了 —— 所以在页面里迭代：
//   已经找到的 id 在着色器里 discard（查一张 256×N 的标记纹理），再扫一遍所有机位，直到一个新的都没有。
//   保守起见：画面按 2.4:1 超宽屏 + 竖直 fov 多 4°；角色、雨、半透明物体、线、点精灵都不当遮挡物；面片树的 alpha 阈值放低（0.08）；
//   两帧之间机位移动 / 转动大的，中间插值补点（录制帧率低时不漏）；切镜头（一帧内跳 > 3 m 或 > 25°）不插。
//   用法：URL=http://127.0.0.1:8081/?act1=m01&worldprobe=1 TRACE=tools\world\traces\m01-watch.json node C:\Users\pc\gta-pro.js world-probe-m01 tests\world_probe.js
//   PROBE_VERIFY=1：URL 不带 worldprobe（掩码生效），只画 always 层（过场里真正会显示的），扫一遍，期望看见的 id 为 0。
//   结果写 tools/world/probe-<id>[-verify].json
const fs = require('fs'), path = require('path');
module.exports = async T => {
  const trace = JSON.parse(fs.readFileSync(path.resolve(process.env.TRACE), 'utf8'));
  const verify = process.env.PROBE_VERIFY === '1';
  // ---- 过场机位（含插值）
  const S = trace.samples.filter(s => s.c && s.id === trace.id);
  const poses = [];
  const qdot = (a, b) => Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]);
  const slerp = (a, b, t) => { let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]; const bb = d < 0 ? b.map(v => -v) : b; d = Math.abs(d); if (d > 0.9995) { const r = a.map((v, i) => v + (bb[i] - v) * t); const L = Math.hypot(...r); return r.map(v => v / L); } const th = Math.acos(d), s = Math.sin(th); return a.map((v, i) => (v * Math.sin((1 - t) * th) + bb[i] * Math.sin(t * th)) / s); };
  for (let i = 0; i < S.length; i++) {
    const s = S[i]; poses.push({ p: s.p, q: s.q, f: s.f, ph: s.ph, t: s.t });
    const nx = S[i + 1]; if (!nx || nx.t - s.t > 2500) continue;
    const dp = Math.hypot(nx.p[0] - s.p[0], nx.p[1] - s.p[1], nx.p[2] - s.p[2]), ang = 2 * Math.acos(Math.min(1, qdot(s.q, nx.q))) * 180 / Math.PI;
    if (dp > 3 || ang > 25) continue;   // 切镜头
    const k = Math.min(10, Math.ceil(Math.max(dp / 0.3, ang / 2)));
    for (let j = 1; j < k; j++) { const t = j / k; poses.push({ p: s.p.map((v, m) => v + (nx.p[m] - v) * t), q: slerp(s.q, nx.q, t), f: s.f + (nx.f - s.f) * t, ph: s.ph, t: Math.round(s.t + (nx.t - s.t) * t), interp: 1 }); }
  }
  T.note({ trace: process.env.TRACE, cineSamples: S.length, poses: poses.length, verify });
  await T.waitFor(`!!(window.__lvl && window.__lvl.S && window.__lvl.warmed)`, 150000);
  await T.sleep(1500);
  T.note({ setup: await T.ev(`(() => { const FW = window.__lvl.S.farWorld; return FW ? { parts: FW.parts.map(p => p.layer + ':' + p.kind + (p.mesh.count != null ? '×' + p.mesh.count : '')), stats: FW.stats } : 'no farWorld'; })()`) });
  // three 的构造器从页面模块里拿：动态 import 同一个 vendor 文件（同一个模块实例）
  await T.ev(`import('./vendor/three.module.min.js').then(m => { window.__THREE = m; return 1; })`);
  await T.ev(`(() => {
    const THREE = window.__THREE, L = window.__lvl, S = L.S, FW = S.farWorld;
    const P = window.__PR = { W: 960, H: 400, seen: {}, first: {} };
    P.rt = new THREE.WebGLRenderTarget(P.W, P.H, { depthBuffer: true });
    P.cam = new THREE.PerspectiveCamera(50, P.W / P.H, 0.04, 260);
    P.buf = new Uint8Array(P.W * P.H * 4);
    P.MH = Math.ceil((FW.data.nid + 2) / 256); P.mdat = new Uint8Array(256 * P.MH * 4);
    P.mtex = new THREE.DataTexture(P.mdat, 256, P.MH, THREE.RGBAFormat); P.mtex.minFilter = P.mtex.magFilter = THREE.NearestFilter; P.mtex.needsUpdate = true;
    const vs = 'attribute float wid;\\n#ifdef CARD\\nattribute float aCell;\\n#endif\\nvarying float vW; varying vec2 vUv;\\nvoid main(){ vW = wid; vUv = uv;\\n#ifdef CARD\\n vUv.x = (uv.x + aCell) * 0.25;\\n#endif\\n vec4 p = vec4(position, 1.0);\\n#ifdef USE_INSTANCING\\n p = instanceMatrix * p;\\n#endif\\n gl_Position = projectionMatrix * modelViewMatrix * p; }';
    const fs = 'uniform sampler2D map; uniform sampler2D maskT; uniform float maskH; varying float vW; varying vec2 vUv;\\nvoid main(){\\n float id = floor(vW + 0.5);\\n if (texture2D(maskT, vec2((mod(id, 256.0) + 0.5) / 256.0, (floor(id / 256.0) + 0.5) / maskH)).r > 0.5) discard;\\n#ifdef CARD\\n if (texture2D(map, vUv).a < 0.08) discard;\\n#endif\\n gl_FragColor = vec4(mod(id, 256.0) / 255.0, mod(floor(id / 256.0), 256.0) / 255.0, floor(id / 65536.0) / 255.0, 1.0); }';
    P.idScene = new THREE.Scene();
    for (const pt of FW.parts) {
      if (${verify ? 'pt.layer !== "always"' : 'false'}) continue;
      const m = pt.mesh; const mat = new THREE.ShaderMaterial({ vertexShader: vs, fragmentShader: fs, uniforms: { map: { value: pt.alpha }, maskT: { value: P.mtex }, maskH: { value: P.MH } }, defines: pt.alpha ? { CARD: 1 } : {}, side: THREE.DoubleSide });
      let c; if (m.isInstancedMesh) { c = new THREE.InstancedMesh(m.geometry, mat, m.count); c.instanceMatrix = m.instanceMatrix; } else if (m.isLineSegments) c = new THREE.LineSegments(m.geometry, mat); else c = new THREE.Mesh(m.geometry, mat);
      c.matrixAutoUpdate = false; c.matrix.copy(m.matrixWorld); c.matrixWorld.copy(m.matrixWorld); c.frustumCulled = false; P.idScene.add(c);
    }
    P.idScene.matrixWorldAutoUpdate = false;
    P.mark = ids => { for (const id of ids) { P.mdat[id * 4] = 255; } P.mtex.needsUpdate = true; };
    return P.idScene.children.length; })()`);
  const B = 60; const passes = [];
  if (verify) {
    // 校验：真实运行时的开关（L.inCine → 远景整组隐藏）下渲染过场机位 A，再把远景组整个从场景里拿掉渲染 B（= ?world=0），逐像素比；
    //   同一个机位再按「非过场」渲染一次 C，和 B 比 —— C≠B 说明这个机位确实拍得到远景（测试有牙），A=B 说明过场里一像素都没变。
    await T.ev(`(window.__PR.vf = { poses: 0, diffA: 0, diffPx: 0, wouldShow: 0, maxPx: 0, worst: null, bufA: new Uint8Array(window.__PR.buf.length) }, 1)`);
    for (let i = 0; i < poses.length; i += B) {
      const batch = JSON.stringify(poses.slice(i, i + B).map(p => [p.p, p.q, p.f, p.ph, p.t]));
      await T.ev(`(() => {
        const THREE = window.__THREE, L = window.__lvl, S = L.S, FW = S.farWorld, r = L.api.renderer, P = window.__PR, V = P.vf;
        const poses = ${batch};
        const ac = r.autoClear, rt0 = r.getRenderTarget(), sm = r.shadowMap.autoUpdate, cine0 = L.inCine;
        r.shadowMap.autoUpdate = false; r.autoClear = true;
        const grab = out => { r.readRenderTargetPixels(P.rt, 0, 0, P.W, P.H, out); };
        const diff = (a, b) => { let n = 0; for (let k = 0; k < a.length; k += 4) if (a[k] !== b[k] || a[k + 1] !== b[k + 1] || a[k + 2] !== b[k + 2]) n++; return n; };
        for (const [p, q, f, ph, t] of poses) {
          P.cam.position.set(p[0], p[1], p[2]); P.cam.quaternion.set(q[0], q[1], q[2], q[3]); P.cam.fov = f + 4; P.cam.aspect = P.W / P.H; P.cam.updateProjectionMatrix(); P.cam.updateMatrixWorld(true);
          if (S.update) { try { S.update(0, P.cam.position); } catch (e) {} }
          r.setRenderTarget(P.rt);
          L.inCine = true; r.render(S.scene, P.cam); grab(V.bufA);                       // A：过场（运行时开关生效）
          S.scene.remove(FW.group); r.render(S.scene, P.cam); grab(P.buf); S.scene.add(FW.group);   // B：没有远景
          const d = diff(V.bufA, P.buf); V.poses++; if (d) { V.diffA++; V.diffPx += d; if (d > V.maxPx) { V.maxPx = d; V.worst = [ph, t, p]; } }
          L.inCine = false; r.render(S.scene, P.cam); grab(V.bufA);                      // C：同机位但不在过场
          if (diff(V.bufA, P.buf)) V.wouldShow++;
        }
        L.inCine = cine0; r.setRenderTarget(rt0); r.autoClear = ac; r.shadowMap.autoUpdate = sm;
        if (L.api.camera && S.update) S.update(0, L.api.camera.position);
        return 1; })()`);
    }
    const vf = await T.ev(`(() => { const V = window.__PR.vf; const FW = window.__lvl.S.farWorld; return { poses: V.poses, posesWithDiff: V.diffA, diffPixels: V.diffPx, maxPx: V.maxPx, worst: V.worst, posesWhereFarWouldShow: V.wouldShow, cineDrawsRuntime: FW.cineDraws, cineFramesRuntime: FW.cineFrames }; })()`);
    const out = path.join(__dirname, '..', 'tools', 'world', `probe-${trace.id}-verify.json`);
    fs.writeFileSync(out, JSON.stringify({ trace: process.env.TRACE, url: process.env.URL, verify: true, cineSamples: S.length, ...vf }, null, 1));
    T.note({ out, ...vf });
    return;
  }
  for (let pass = 0; pass < (verify ? 1 : 8); pass++) {
    await T.ev(`(window.__PR.pass = {}, 1)`);
    for (let i = 0; i < poses.length; i += B) {
      const batch = JSON.stringify(poses.slice(i, i + B).map(p => [p.p, p.q, p.f, p.ph, p.t]));
      await T.ev(`(() => {
        const THREE = window.__THREE, L = window.__lvl, S = L.S, FW = S.farWorld, r = L.api.renderer, P = window.__PR;
        const poses = ${batch};
        const hid = []; const hide = o => { if (o.visible) { o.visible = false; hid.push(o); } };
        hide(FW.group);
        for (const a of L.cast || []) if (a.root) hide(a.root);
        S.scene.traverse(o => { if (o.isPoints || o.isSprite || o.isLine) hide(o); else if (o.isMesh && !o.isSkinnedMesh) { const ms = Array.isArray(o.material) ? o.material : [o.material]; if (ms.some(m => m && (m.transparent || m.opacity < 1))) hide(o); } else if (o.isSkinnedMesh) hide(o); });
        const ac = r.autoClear, cc = r.getClearColor(new THREE.Color()), ca = r.getClearAlpha(), rt0 = r.getRenderTarget(), sm = r.shadowMap.autoUpdate;
        r.shadowMap.autoUpdate = false;
        for (const [p, q, f, ph, t] of poses) {
          P.cam.position.set(p[0], p[1], p[2]); P.cam.quaternion.set(q[0], q[1], q[2], q[3]); P.cam.fov = f + 4; P.cam.aspect = P.W / P.H; P.cam.updateProjectionMatrix(); P.cam.updateMatrixWorld(true);
          if (S.update) { try { S.update(0, P.cam.position); } catch (e) {} }
          FW.group.visible = false;
          r.setRenderTarget(P.rt); r.autoClear = true; r.setClearColor(0x000000, 0); r.render(S.scene, P.cam);
          r.autoClear = false; r.clear(true, false, false); r.render(P.idScene, P.cam);
          r.readRenderTargetPixels(P.rt, 0, 0, P.W, P.H, P.buf);
          const b = P.buf; for (let k = 0; k < b.length; k += 4) { if (b[k + 3] === 0) continue; const id = b[k] + b[k + 1] * 256 + b[k + 2] * 65536; if (!id) continue; P.pass[id] = (P.pass[id] || 0) + 1; P.seen[id] = (P.seen[id] || 0) + 1; if (!P.first[id]) P.first[id] = [ph, t, p.map(v => +v.toFixed(1))]; }
        }
        r.setRenderTarget(rt0); r.autoClear = ac; r.setClearColor(cc, ca); r.shadowMap.autoUpdate = sm;
        for (const o of hid) o.visible = true;
        if (L.api.camera && S.update) S.update(0, L.api.camera.position);
        return 1; })()`);
    }
    const found = await T.ev(`Object.keys(window.__PR.pass).map(Number)`);
    passes.push(found.length); T.note({ pass, newIds: found.length });
    if (!found.length) break;
    await T.ev(`(window.__PR.mark(${JSON.stringify(found)}), 1)`);
  }
  const seen = await T.ev(`window.__PR.seen`);
  const first = await T.ev(`window.__PR.first`);
  const kinds = await T.ev(`window.__lvl.S.farWorld.data.kinds`);
  const ids = Object.keys(seen).map(Number).sort((a, b) => a - b);
  const byKind = {}; for (const id of ids) { const k = Object.entries(kinds).find(([, [a, b]]) => id >= a && id <= b); const n = k ? k[0] : '?'; byKind[n] = (byKind[n] || 0) + 1; }
  const out = path.join(__dirname, '..', 'tools', 'world', `probe-${trace.id}${verify ? '-verify' : ''}.json`);
  fs.writeFileSync(out, JSON.stringify({ trace: process.env.TRACE, url: process.env.URL, verify, poses: poses.length, cineSamples: S.length, passes, visibleIds: ids, pixels: seen, firstSeen: first, byKind }, null, 1));
  T.note({ out, visible: ids.length, passes, byKind });
};
