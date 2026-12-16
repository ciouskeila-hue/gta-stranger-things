// shader-warm.js — 在黑场 / 载入画面后面把场景里所有材质的着色器编好、贴图传到显卡，不卡主线程。
//
// 为什么：ANGLE（D3D11）上每个着色器程序第一次链接要 100–300 ms，序章 + 霍金斯加起来几百个程序。
// three.js 默认在第一次画到某个物体时同步编译（gl.getProgramInfoLog 会一直等到链接完成），
// 实测启动时主线程被卡住 20 秒以上。renderer.compileAsync 借 KHR_parallel_shader_compile 在驱动的
// 后台线程里编，主线程只隔一会儿查一下好了没有。
// 贴图同理：第一次用到时才 texImage2D 上传（实测 6 秒），这里按每帧 25 ms 的预算一张张传。
//
// R9 分帧预编译（霍金斯首帧冻结）：没有 KHR_parallel_shader_compile 时（SwiftShader、部分手机），
// compileAsync(全场) 等于一次同步 compile()：几百个 compileShader / linkProgram 一口气排进 GPU 进程，
// three r160 在无扩展时 isReady() 恒 true，Promise 立即 resolve，40 s race 形同虚设；随后第一个要
// 读 program 的同步调用（首帧 getUniforms / checkShaderErrors 的 getProgramInfoLog）要等整条队列编完，
// 主线程一停就是几分钟（eval 全超时）。现在：
//  - 收集代表 mesh：每个 (材质, 物体旗标[instancing/skinning/morph/顶点色/tangent/uv1...]) 一条，
//    按近似 program key（材质类型 + 贴图槽 + defines + customProgramCacheKey + 物体旗标）去重；
//  - 按优先级排序：可见 > 隐藏，视锥内 > 外，大面积 > 小件，近 > 远（opts.priority 可加分）；
//  - 一次 compile 一个物体（假场景只含该物体，targetScene = 真场景：灯光 / fog / environment 一致，
//    opts.prepare 包住每一步以便选到真正绘制用的 render target 变体）；产生新 program 时立刻
//    getUniforms() 强制链接完这一个（阻塞只限一个 program），然后让出主线程（eval / 输入 / 计时器可跑）；
//    命中缓存的物体在 12 ms 时间片内连做；有 KHR 时最多 4 个并行 compileAsync，不阻塞；
//  - 总预算 opts.timeout（编译 + 贴图），超时剩余记 skipped；opts.tail=true 时剩余的在 idle 里
//    一次一个继续编（每个之间隔 2 帧），总上限 opts.tailTimeout；
//  - 进度：globalThis.__warm（数组，每次 warm 一条记录，__warm.live = 当前那条，边跑边更新），
//    console 每 20 个变体或 5 s 一行 [warm]。
// 小场景快速路径：没要求 sliced、有 KHR 或变体数 <= smallVariants(24) 时照旧 compileAsync(全场)
// （序章 / levelkit 在真 GPU 上行为不变）。
//
// R9b 贴图分级（R9 实测：编译段过关后 tex 9/340 卡死 >200 s）：
//  - 无 KHR 时每张 initTexture 后 gl.getError() 做一次 GL 往返，把这张图在 GPU 进程里的真实耗时（解码 /
//    texImage2D / 生成 mipmap）记在这一步；否则上传只是排队，排满后在第 10 张或首帧的某个同步点一起结账，
//    预算检查也就形同虚设。步与步之间让出主线程。
//  - 分级 opts.texMode（game.js: ?texwarm=0/1/2）：'all'（2）全传原图 = R9 行为，有 KHR 时 auto 即此；
//    'tiered'（1，无 KHR 时 auto）：首帧要画的（可见且在视锥内，或 priority >= 400）且 <= smallMax(1024) px 的
//    启动时传；首帧要画的大图传 liteMax(1024) px 的缩小副本（lite：软件 canvas 缩放、anisotropy <= 4，
//    mipmap 照常）；不在首帧的 <= 1024 px 放 tail；不在首帧的大图不预传（真用到时首绘才传）；'off'（0）一张不传。
//  - 启动贴图预算 texBudget（默认 10 s），单张超 texCapMs（3 s）提前收手，剩下的记 texSkipped / texStop；
//    tail：每张隔 2 帧，按实测 ms/Mpx 预估超 tailTexCapMs(400 ms) 的不传（texDeferred），单张实测超了整个 tail 停。
//  - onBeforeCompile 里加进 shader.uniforms 的贴图（地面 leafLitter / groundCoverage 等）编译后从
//    renderer.properties 补进清单（以前漏掉，首帧才同步传）。
//  - 进度：rec.texStep = {i,n,name,w,h,type,tier,ms}；> 512 px 的每张上传前打一行 [warm] tex，> 250 ms 的再警告一行。
//
// R9c（R9b 实测：boot 过关后 tail 第一张 1024 px 贴图 43 s，GPU 进程 Context Lost / Restored）：
//  - 无 KHR_parallel_shader_compile 时 tail 贴图全关：剩下的只记 texDeferred（rec.tail.texDeferred，不 initTexture，
//    真用到时首绘才传）；有 KHR 时 tail 行为不变。
//  - 无 KHR 时 tail 编译只做命中 boot 已编 key 的 cache hit（近似 key 不在 boot 集合里的记 tail.syncSkipped，不编）；
//    万一 cache hit 仍产生了新 program（近似 key 偏差 = 一次同步链接），tail 编译立即停（tail.syncStop）。
//  - ?warmtail=1（或 opts.tailSync=true）恢复 R9b 的无 KHR tail（贴图 + 编译照传照编）。
//
// C 线（手机 1.96 GB OOM / sceneTex mobile ~772 MB）：有 KHR 时 auto='all' + legacy 全量预上传（含隐藏贴图）
// 在手机上等于把整个场景贴图一次性驻留。低内存（coarse / ?mobile=1 / deviceMemory<=4）时 auto 改 tiered、
// 强制 sliced（不走 legacy），且预上传受 byte budget 约束（默认 256 MB，RGBA+mips 估算，boot+tail 累计，
// 超额记 texDeferred、首绘才传）；?warmmem=<MB> 覆写（0=不限），opts.texByteBudget（bytes）亦可。
// 显式 texMode（?texwarm=）仍尊重呼叫方，只受 budget 约束。桌面默认不变（all + 不限）。
import * as THREE from './vendor/three.module.min.js';
const WARM_Q = (() => { try { return new URLSearchParams(typeof location !== 'undefined' ? location.search : ''); } catch (e) { return null; } })();

const frameWait = () => new Promise(r => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(() => r()) : setTimeout(r, 16)));
const frameOrTimer = () => Promise.race([frameWait(), new Promise(r => setTimeout(r, 50))]);   // rAF can be throttled
const yieldTask = () => new Promise(r => setTimeout(r, 0));   // macrotask: CDP eval / input / timers get a turn
const sleep = ms => new Promise(r => setTimeout(r, Math.max(0, ms)));
const now = () => performance.now();
const hashStr = s => { let h = 5381; for (let i = 0; i < s.length; i++) h = (h * 33 + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36) + ':' + s.length; };
const MAPS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap', 'bumpMap', 'displacementMap',
  'lightMap', 'specularMap', 'envMap', 'gradientMap', 'clearcoatMap', 'clearcoatNormalMap', 'transmissionMap', 'thicknessMap', 'sheenColorMap'];
const matsOf = o => (o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : []);
const progCount = r => (r.info && r.info.programs ? r.info.programs.length : 0);
function hasParallel(renderer) {
  try { return !!(renderer.extensions && renderer.extensions.has('KHR_parallel_shader_compile')); } catch (e) { return false; }
}

// ---------------------------------------------------------------- textures (R9b)
const TEX_MODES = { auto: 'auto', '': 'auto', off: 'off', 0: 'off', tiered: 'tiered', 1: 'tiered', all: 'all', 2: 'all' };
// C 线低内存策略（纯函数，离线可测）：texMode 只解析显式值，auto 留给呼叫方结合 parallel 决定，
// 但 lowMem 的 auto 直接定 tiered。texByteBudget: bytes，Infinity = 不限。
export function warmMemPolicy({ coarse = false, mobileQuery = false, deviceMemory = 0, texMode = 'auto', warmmemMB = null } = {}) {
  const lowMem = !!coarse || !!mobileQuery || (deviceMemory > 0 && deviceMemory <= 4);
  const explicit = TEX_MODES[String(texMode)] || 'auto';
  const tm = explicit !== 'auto' ? explicit : (lowMem ? 'tiered' : 'auto');
  let texByteBudget = lowMem ? 256 * 1048576 : Infinity;
  if (warmmemMB != null && Number.isFinite(+warmmemMB)) texByteBudget = +warmmemMB > 0 ? +warmmemMB * 1048576 : Infinity;
  return { lowMem, texMode: tm, texByteBudget };
}
function memPolicy(optsTexMode, optsBudget) {
  let coarse = false, mobileQuery = false, deviceMemory = 0;
  try { coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches; } catch (e) { /* no DOM */ }
  try { mobileQuery = !!(WARM_Q && WARM_Q.get('mobile') === '1'); } catch (e) { /* ignore */ }
  try { deviceMemory = (typeof navigator !== 'undefined' && navigator.deviceMemory) || 0; } catch (e) { /* ignore */ }
  const warmmemMB = WARM_Q && WARM_Q.has('warmmem') ? +WARM_Q.get('warmmem') : null;
  const p = warmMemPolicy({ coarse, mobileQuery, deviceMemory, texMode: optsTexMode, warmmemMB });
  if (optsBudget != null && Number.isFinite(optsBudget)) p.texByteBudget = optsBudget > 0 ? optsBudget : Infinity;
  return p;
}
const TIER_RANK = { boot: 0, lite: 0, tail: 1, skip: 2 };
function texDims(t) {
  const im = t.image;
  if (t.isCubeTexture) { const f = Array.isArray(im) ? im[0] : null; return [(f && f.width) | 0, (f && f.height) | 0, 6]; }
  return [(im && (im.videoWidth || im.naturalWidth || im.width)) | 0, (im && (im.videoHeight || im.naturalHeight || im.height)) | 0, 1];
}
function texType(t) {
  const im = t.image;
  if (t.isVideoTexture) return 'video';
  if (t.isCubeTexture) return 'cube';
  if (t.isCompressedTexture) return 'compressed';
  if (t.isDataTexture || t.isData3DTexture || t.isDataArrayTexture || (im && im.data)) return 'data';
  if (typeof HTMLCanvasElement !== 'undefined' && im instanceof HTMLCanvasElement) return 'canvas';
  if (typeof OffscreenCanvas !== 'undefined' && im instanceof OffscreenCanvas) return 'canvas';
  if (typeof ImageBitmap !== 'undefined' && im instanceof ImageBitmap) return 'bitmap';
  if (typeof HTMLImageElement !== 'undefined' && im instanceof HTMLImageElement) return 'img';
  return t.isCanvasTexture ? 'canvas' : 'other';
}
function texFile(t) {
  const s = t.image && (t.image.currentSrc || t.image.src);
  return typeof s === 'string' && s && !s.startsWith('data:') && !s.startsWith('blob:') ? s.split('?')[0].split('/').pop().slice(0, 40) : '';
}
// texture -> { t, w, h, faces, px, type, name, score, vis, now, tier, done }; best-scored user's score, now = any user drawn in frame 1
function texturesOf(m, e, T, extraUniforms) {
  const add = (t, k) => {
    if (!t || !t.isTexture || t.isRenderTargetTexture || !t.image) return;
    let r = T.get(t);
    if (!r) {
      const [w, h, faces] = texDims(t), f = t.name || texFile(t);
      r = { t, w, h, faces, px: w * h * faces, type: texType(t), name: ((f ? f + ' ' : '') + (m.name || m.type) + '.' + k).slice(0, 80),
        score: -Infinity, vis: false, now: false, tier: '', done: false, ord: T.size };
      T.set(t, r);
    }
    if (e.score > r.score) r.score = e.score;
    r.vis = r.vis || e.vis; r.now = r.now || e.now;
  };
  for (const k in m) add(m[k], k);
  if (m.uniforms) for (const k in m.uniforms) { const u = m.uniforms[k]; if (u) add(u.value, k); }
  if (extraUniforms) for (const k in extraUniforms) { const u = extraUniforms[k]; if (u) add(u.value, k); }
}

// object-side program flags (three getParameters reads these from the object / geometry)
function objFlags(o) {
  const g = o.geometry, a = (g && g.attributes) || {}, ma = g && g.morphAttributes;
  return [o.isInstancedMesh ? 'I' + (o.instanceColor ? 'c' : '') : '', o.isSkinnedMesh ? 'S' : '', o.isBatchedMesh ? 'B' : '',
    o.isPoints ? 'P' : o.isLine ? 'L' : o.isSprite ? 'Sp' : '',
    a.color ? a.color.itemSize : 0, a.tangent ? 't' : '', a.uv1 ? 'u1' : '', a.uv2 ? 'u2' : '', a.uv3 ? 'u3' : '',
    ma ? Object.keys(ma).filter(k => ma[k] && ma[k].length).map(k => k + ma[k].length).join('+') : '',
    o.receiveShadow ? 'r' : ''].join('.');
}
// approximate three program key of a material (one compile per distinct value)
function matKey(m) {
  let ck = '', df = '';
  try { ck = typeof m.customProgramCacheKey === 'function' ? String(m.customProgramCacheKey()) : ''; } catch (e) { ck = 'err'; }
  try { df = m.defines ? JSON.stringify(m.defines) : ''; } catch (e) { df = '?'; }
  const src = m.isShaderMaterial ? hashStr((m.vertexShader || '') + '\u0000' + (m.fragmentShader || '')) : '';
  return [m.type, MAPS.map(k => (m[k] ? 1 : 0)).join(''), m.envMap ? m.envMap.mapping : 0, m.vertexColors ? 1 : 0, m.side,
    m.flatShading ? 1 : 0, m.transparent ? 1 : 0, m.alphaTest > 0 ? 1 : 0, m.alphaHash ? 1 : 0, m.fog ? 1 : 0, m.wireframe ? 1 : 0,
    m.clearcoat > 0 ? 1 : 0, m.transmission > 0 ? 1 : 0, m.sheen > 0 ? 1 : 0, m.iridescence > 0 ? 1 : 0, m.anisotropy > 0 ? 1 : 0,
    m.dithering ? 1 : 0, m.toneMapped === false ? 0 : 1, m.premultipliedAlpha ? 1 : 0, df, src, hashStr(ck)].join(',');
}

// representative (material, object-flags) entries, priority-sorted; textures keyed by their best user
function collect(scene, camera, priority) {
  scene.updateMatrixWorld();
  camera.updateMatrixWorld();
  const pm = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  const fr = new THREE.Frustum().setFromProjectionMatrix(pm);
  const sph = new THREE.Sphere(), cp = camera.getWorldPosition(new THREE.Vector3());
  const entries = [], seen = new Map();
  let lights = 0, lightsHidden = 0;
  const walk = (o, vis) => {
    vis = vis && o.visible;
    if (o.isLight) { lights++; if (!vis) lightsHidden++; }
    const ms = o.isLight ? [] : matsOf(o);
    if (ms.length) {
      let inView = false, r = 0, d = 0;
      try {
        let bs = null;
        if (o.isInstancedMesh) { if (!o.boundingSphere && o.computeBoundingSphere) o.computeBoundingSphere(); bs = o.boundingSphere; }
        else if (o.geometry && o.geometry.attributes && o.geometry.attributes.position) {
          if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
          bs = o.geometry.boundingSphere;
        }
        if (bs) {
          sph.copy(bs).applyMatrix4(o.matrixWorld);
          r = sph.radius; d = Math.max(0, sph.center.distanceTo(cp) - r);
          inView = o.frustumCulled === false || fr.intersectsSphere(sph);
        }
      } catch (e) { /* odd geometry: unknown size */ }
      let extra = 0;
      if (priority) { try { extra = +priority(o) || 0; } catch (e) { extra = 0; } }
      const score = (vis ? 0 : -2000) + (inView && vis ? 600 : 0) + Math.min(300, r * 2) - Math.min(250, d / 4) + extra;
      const drawnNow = vis && (inView || extra >= 400);   // R9b: drawn in the first frame (or high priority)
      const fl = objFlags(o);
      for (const m of ms) {
        if (!m) continue;
        const ek = m.uuid + '|' + fl;
        const e = seen.get(ek);
        if (e) { e.uses++; e.now = e.now || drawnNow; if (score > e.score) { e.obj = o; e.score = score; e.vis = vis; e.inView = inView; } continue; }
        const ne = { obj: o, mat: m, flags: fl, score, vis, inView, now: drawnNow, uses: 1 };
        seen.set(ek, ne); entries.push(ne);
      }
    }
    for (const c of o.children) walk(c, vis);
  };
  walk(scene, true);
  // dedupe by approximate program key: the best-scored entry of each key first, the rest (cache hits) after
  const groups = new Map();
  for (const e of entries) {
    e.key = matKey(e.mat) + '#' + e.flags;
    const g = groups.get(e.key);
    if (!g || e.score > g.score) groups.set(e.key, e);
  }
  const reps = [...groups.values()].sort((a, b) => b.score - a.score);
  const repSet = new Set(reps);
  const rest = entries.filter(e => !repSet.has(e)).sort((a, b) => b.score - a.score);
  const order = reps.concat(rest);
  const T = new Map();
  for (const e of order) texturesOf(e.mat, e, T);
  return { order, variants: reps.length, entries: entries.length, T, lights, lightsHidden };
}

const nameOf = e => ((e.mat.name || e.mat.type) + (e.obj.name ? ' @' + e.obj.name : '')).slice(0, 80);

export function warmShaders(renderer, scene, camera, opts = {}) {
  const {
    timeout = 30000, label = '', textures = true, prepare = fn => fn(), sliced = 'auto', smallVariants = 24,
    priority = null, tail = false, tailTimeout = 120000, sliceMs = 12, stepWarnMs = 5000,
    texMode = 'auto', texBudget = 10000, texCapMs = 3000, tailTexBudget = 60000, tailTexCapMs = 400, texByteBudget = null,
    smallMax = 1024, liteMax = 1024, texSync = null, texLogAll = false,
    tailSync = !!(WARM_Q && WARM_Q.get('warmtail') === '1'),   // R9c: no-KHR tail as in R9b (sync uploads / compiles)
  } = opts;
  const t0 = now();
  const parallel = hasParallel(renderer);
  const mem = memPolicy(texMode, texByteBudget);
  let tm = textures ? mem.texMode : 'off';
  if (tm === 'auto') tm = parallel ? 'all' : 'tiered';
  const W = globalThis.__warm || (globalThis.__warm = []);
  const rec = {
    label, mode: '', ms: 0, budgetMs: timeout, parallel, phase: 'collect', done: false,
    entries: 0, variants: 0, compiled: 0, cached: 0, newPrograms: 0, skipped: 0, failed: 0, step: 0,
    textures: 0, texUploaded: 0, texSkipped: 0, programs: progCount(renderer), programsStart: progCount(renderer),
    lights: 0, lightsHidden: 0, stepMaxMs: 0, slowest: [], skippedNames: [], tail: null,
    texMode: tm, texSync: texSync == null ? !parallel : !!texSync, texPlan: null, texPlanHead: [], texBig: [], texStep: null,
    texAlready: 0, texDeferred: 0, texFailed: 0, texMs: 0, texStop: '', texSlowest: [], texLite: [],
    lowMem: mem.lowMem, texByteBudgetMB: Number.isFinite(mem.texByteBudget) ? Math.round(mem.texByteBudget / 1048576) : null, texBytesMB: 0,
  };
  W.push(rec); W.live = rec;
  let C;
  try { C = collect(scene, camera, priority); } catch (e) { console.warn('[warm] collect failed, legacy path', e); C = null; }
  if (C) Object.assign(rec, { entries: C.entries, variants: C.variants, textures: textures ? C.T.size : 0, lights: C.lights, lightsHidden: C.lightsHidden });
  // lowMem 强制 sliced：legacy 会把隐藏贴图也全量预上传，正是手机 OOM 的一条路
  const useSliced = !!C && (mem.lowMem || sliced === true || (sliced === 'auto' && !parallel && C.variants > smallVariants));
  const finish = () => {
    rec.ms = Math.round(now() - t0); rec.programs = progCount(renderer); rec.done = true; rec.phase = 'done';
    console.log(`[warm] ${label} done ${rec.ms} ms · mode ${rec.mode} · variants ${rec.variants} (compiled ${rec.compiled}, cached ${rec.cached}, skipped ${rec.skipped})`
      + ` · programs ${rec.programsStart} -> ${rec.programs} · textures ${rec.texUploaded}/${rec.textures} (${tm}, ${rec.texMs} ms`
      + `${rec.texSkipped ? ', skipped ' + rec.texSkipped : ''}${rec.texStop ? ', stop ' + rec.texStop : ''})`);
    return rec.ms;
  };
  if (!useSliced) { rec.mode = 'fast'; return legacy(renderer, scene, camera, { timeout, textures, prepare, rec }).then(finish); }
  rec.mode = parallel ? 'sliced-parallel' : 'sliced';
  const texReserve = textures && tm !== 'off' && C.T.size ? Math.min(tm === 'tiered' ? texBudget : 8000, timeout * 0.15) : 0;
  const ctx = { renderer, scene, camera, prepare, rec, order: C.order, parallel, sliceMs, stepWarnMs, label, t0,
    texSync: rec.texSync, texCapMs, tailTexCapMs, tailTexBudget, smallMax, liteMax, lite: tm === 'tiered', texLogAll, rate: 0, rateS: [],
    texByteBudget: mem.texByteBudget, texBytes: 0,
    tailSync: parallel || !!tailSync, bootKeys: null };
  console.log(`[warm] ${label} start · ${C.variants} variants / ${C.entries} entries · ${C.T.size} textures · lights ${C.lights}`
    + ` (hidden ${C.lightsHidden}) · KHR_parallel ${parallel} · budget ${timeout} ms · texMode ${tm}`
    + (mem.lowMem ? ` · lowMem texByteBudget ${rec.texByteBudgetMB} MB` : ''));
  return (async () => {
    rec.phase = 'compile';
    const end = await compileRun(ctx, 0, t0 + timeout - texReserve, false);
    rec.skipped = C.order.length - end;
    ctx.bootKeys = new Set(); for (let k = 0; k < end; k++) ctx.bootKeys.add(C.order[k].key);   // R9c: programs boot really built
    for (let k = end; k < C.order.length && rec.skippedNames.length < 12; k++) rec.skippedNames.push(nameOf(C.order[k]));   // highest priority first
    let tEnd = 0, list = [];
    if (textures) {
      rec.phase = 'textures';
      try { addShaderUniformTextures(renderer, C); } catch (e) { /* properties shape changed: material slots only */ }
      list = planTextures(C.T, tm, ctx);
      const cnt = { boot: 0, lite: 0, tail: 0, skip: 0 };
      for (const r of list) cnt[r.tier]++;
      rec.textures = list.length; rec.texPlan = cnt;
      rec.texPlanHead = list.slice(0, 12).map(r => `${r.tier} ${r.name} ${r.w}x${r.h} ${r.type}`);
      rec.texBig = list.filter(r => Math.max(r.w, r.h) > smallMax).slice(0, 24).map(r => `${r.tier} ${r.name} ${r.w}x${r.h} ${r.type}`);
      const tBudget = tm === 'all' ? Math.max(0, t0 + timeout - now()) : texBudget;
      console.log(`[warm] ${label} textures · mode ${tm} · boot ${cnt.boot} + lite ${cnt.lite} · tail ${cnt.tail} · skip ${cnt.skip}`
        + ` · budget ${Math.round(tBudget)} ms · sync ${rec.texSync} · first: ${rec.texPlanHead.slice(0, 6).join(' | ')}`);
      if (rec.texBig.length) console.log(`[warm] ${label} textures > ${smallMax} px: ${rec.texBig.join(' | ')}`);
      tEnd = await upload(ctx, list, 0, Math.min(t0 + timeout, now() + tBudget), false);
      rec.texSkipped = list.filter(r => !r.done).length;
    }
    const ms = finish();
    const texLeft = list.some((r, k) => k >= tEnd && !r.done && r.tier !== 'skip');
    if (tail && (end < C.order.length || texLeft)) runTail(ctx, end, list, tEnd, tailTimeout);
    return ms;
  })();
}

// one entry at a time; new program -> link it now (bounded block) and yield; cache hits share a time slice
async function compileRun(ctx, start, deadline, isTail) {
  const { renderer, scene, camera, prepare, rec, order, parallel, sliceMs, stepWarnMs, label } = ctx;
  const props = renderer.properties;
  const forceLink = mats => {
    for (const m of mats) { const p = props && props.get(m), prog = p && p.currentProgram; if (prog && typeof prog.getUniforms === 'function') prog.getUniforms(); }
  };
  const inflight = [];
  let i = start, sliceT = now(), lastLog = now(), lastN = 0;
  const R = isTail ? rec.tail : rec;
  for (; i < order.length; i++) {
    if (now() > deadline) break;
    const e = order[i];
    const hitsOnly = isTail && !ctx.tailSync;   // R9c: no KHR -> a tail compile must not link anything synchronously
    if (hitsOnly && !(ctx.bootKeys && ctx.bootKeys.has(e.key))) { R.syncSkipped = (R.syncSkipped || 0) + 1; R.step = i + 1; continue; }
    const fake = { traverse: cb => cb(e.obj), traverseVisible: () => {} };   // lights / fog / env come from targetScene
    const p0 = progCount(renderer), ts = now();
    let mats = null;
    try {
      if (parallel) inflight.push(Promise.resolve(prepare(() => renderer.compileAsync(fake, camera, scene))).catch(() => { R.failed++; }));
      else mats = prepare(() => renderer.compile(fake, camera, scene));
    } catch (err) { R.failed++; console.warn('[warm] compile failed', nameOf(e), err); }
    const fresh = progCount(renderer) - p0;
    if (fresh > 0) {
      if (!parallel && mats) { try { forceLink(mats); } catch (err) { R.failed++; } }
      const ms = Math.round(now() - ts);
      R.compiled++; R.newPrograms += fresh;
      if (!isTail) {
        rec.stepMaxMs = Math.max(rec.stepMaxMs, ms);
        rec.slowest.push({ name: nameOf(e), ms, programs: fresh }); rec.slowest.sort((a, b) => b.ms - a.ms); if (rec.slowest.length > 8) rec.slowest.length = 8;
      }
      if (ms > stepWarnMs) console.warn(`[warm] ${label} slow program ${ms} ms: ${nameOf(e)} (${e.key.slice(0, 60)})`);
      if (hitsOnly) {   // approximate key missed: this was a sync link after all -> stop the tail compile here
        R.syncStop = nameOf(e) + ' ' + ms + ' ms'; R.step = i + 1; i++;
        console.warn(`[warm] ${label} tail: cache hit made ${fresh} program(s) without KHR (${R.syncStop}), tail compile stopped`);
        break;
      }
      if (parallel) { if (inflight.length >= 4) await Promise.race([Promise.all(inflight.splice(0)), sleep(deadline - now())]); else await yieldTask(); }
      else if (isTail) { await frameOrTimer(); await frameOrTimer(); }
      else await yieldTask();
      sliceT = now();
    } else {
      R.cached++;
      if (now() - sliceT > sliceMs) { await (isTail ? frameOrTimer() : yieldTask()); sliceT = now(); }
    }
    R.step = i + 1;
    if (R.compiled - lastN >= 20 || now() - lastLog > 5000) {
      lastN = R.compiled; lastLog = now();
      console.log(`[warm] ${label}${isTail ? ' tail' : ''} ${i + 1}/${order.length} · compiled ${R.compiled} cached ${R.cached} · programs ${progCount(renderer)}`
        + ` · ${((now() - ctx.t0) / 1000).toFixed(1)} s · last ${nameOf(e)}`);
    }
  }
  if (inflight.length) await Promise.race([Promise.all(inflight), sleep(Math.max(500, deadline - now()))]);
  rec.programs = progCount(renderer);
  return i;
}

// textures that onBeforeCompile put into shader.uniforms (ground leafLitter / groundCoverage ...) only exist
// after the compile: three keeps them in renderer.properties.get(material).uniforms
function addShaderUniformTextures(renderer, C) {
  const props = renderer.properties;
  if (!props || typeof props.get !== 'function') return;
  for (const e of C.order) { const p = props.get(e.mat); if (p && p.uniforms) texturesOf(e.mat, e, C.T, p.uniforms); }
}

function planTextures(T, mode, o) {
  const list = [...T.values()];
  const liteOk = r => o.lite && (r.type === 'canvas' || r.type === 'img' || r.type === 'bitmap' || r.type === 'other');
  for (const r of list) {
    const big = Math.max(r.w, r.h) > o.smallMax;
    if (r.type === 'video' || mode === 'off') r.tier = 'skip';
    else if (mode === 'all') r.tier = 'boot';
    else if (r.now) r.tier = !big ? 'boot' : liteOk(r) ? 'lite' : 'boot';
    else r.tier = big ? 'skip' : 'tail';
  }
  list.sort((a, b) => TIER_RANK[a.tier] - TIER_RANK[b.tier] || b.score - a.score || a.ord - b.ord);
  return list;
}

// first-frame big texture on a weak GPU: upload a liteMax copy (software canvas, so the upload is a plain pixel copy).
// Cost: half / quarter texel density on that texture; anisotropy capped at 4; mipmaps kept (no shimmer).
function liteImage(r, maxSide, rec) {
  const t = r.t, im = t.image;
  if (typeof document === 'undefined' || !im || (t.userData && t.userData.warmLite)) return 0;
  const s = maxSide / Math.max(r.w, r.h);
  if (!(s < 1)) return 0;
  const ts = now();
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(r.w * s)); c.height = Math.max(1, Math.round(r.h * s));
  const g = c.getContext('2d', { willReadFrequently: true });
  if (!g) return 0;
  try { g.drawImage(im, 0, 0, c.width, c.height); } catch (e) { return 0; }
  if (t.userData) t.userData.warmLite = { from: r.w + 'x' + r.h, to: c.width + 'x' + c.height, anisotropy: t.anisotropy };
  t.image = c;
  if (t.anisotropy > 4) t.anisotropy = 4;
  t.needsUpdate = true;
  rec.texLite.push(`${r.name} ${r.w}x${r.h}->${c.width}x${c.height}`);
  r.w = c.width; r.h = c.height; r.px = r.w * r.h * r.faces;
  return Math.round(now() - ts);
}

const addStop = (rec, why) => { rec.texStop = rec.texStop ? rec.texStop + '; ' + why : why; };   // boot reason kept when the tail adds one
// one texture at a time (list is tier-sorted). Boot: tiers boot + lite. Tail: everything not 'skip', 2 frames apart.
// With texSync each upload is followed by a GL round trip, so its real cost lands on this step.
async function upload(ctx, list, start, deadline, isTail) {
  const { renderer, rec, label } = ctx;
  if (!renderer.initTexture) return list.length;
  const gl = ctx.texSync && typeof renderer.getContext === 'function' ? renderer.getContext() : null;
  const props = renderer.properties;
  const capMs = isTail ? ctx.tailTexCapMs : ctx.texCapMs;
  const want = isTail ? r => r.tier !== 'skip' : r => r.tier === 'boot' || r.tier === 'lite';
  let i = start, tb = now();
  for (; i < list.length; i++) {
    const r = list[i];
    if (!want(r)) break;
    if (r.done) continue;
    if (now() > deadline) { addStop(rec, isTail ? 'tail budget' : 'budget'); break; }
    const t = r.t;
    let p = null;
    try { p = props && props.get(t); } catch (e) { p = null; }
    if (p && t.version > 0 && p.__version === t.version) {   // drawn already: resident, counts against the budget
      r.done = true; rec.texAlready++; ctx.texBytes += r.px * 16 / 3; rec.texBytesMB = Math.round(ctx.texBytes / 1048576); continue;
    }
    if (isTail && !ctx.parallel && ctx.rate > 0) {
      const px = r.tier === 'lite' ? Math.min(r.px, ctx.liteMax * ctx.liteMax) : r.px;
      if (px / 1e6 * ctx.rate > capMs) { r.tier = 'skip'; rec.texDeferred++; continue; }   // first draw pays, if ever
    }
    const liteMs = r.tier === 'lite' ? liteImage(r, ctx.liteMax, rec) : 0;
    // C 线 byte budget（boot+tail 累计，plan 已按 frame1 优先排序）：超额不预上传，首绘才传
    const estBytes = r.px * 16 / 3;
    if (ctx.texBytes + estBytes > ctx.texByteBudget) {
      r.tier = 'skip'; r.deferred = true; rec.texDeferred++;
      if (isTail && rec.tail) rec.tail.texDeferred++;
      continue;
    }
    rec.texStep = { i: i + 1, n: list.length, name: r.name, w: r.w, h: r.h, type: r.type, tier: r.tier, tail: isTail, ms: -1, liteMs };
    if (Math.max(r.w, r.h) > 512 || ctx.texLogAll) console.log(`[warm] ${label}${isTail ? ' tail' : ''} tex ${i + 1}/${list.length} ${r.tier} ${r.name} ${r.w}x${r.h} ${r.type}`);
    const ts = now();
    try { renderer.initTexture(t); if (gl) gl.getError(); r.done = true; rec.texUploaded++; ctx.texBytes += estBytes; rec.texBytesMB = Math.round(ctx.texBytes / 1048576); if (isTail) rec.tail.texUploaded++; }
    catch (e) { rec.texFailed++; r.tier = 'skip'; }
    const ms = Math.round(now() - ts);
    rec.texStep.ms = ms; rec.texMs += ms;
    if (gl && r.px >= 65536) {
      ctx.rateS.push(ms / (r.px / 1e6)); ctx.rateS.sort((a, b) => a - b); ctx.rate = ctx.rateS[ctx.rateS.length >> 1];
    }
    rec.texSlowest.push({ name: r.name, w: r.w, h: r.h, ms }); rec.texSlowest.sort((a, b) => b.ms - a.ms); if (rec.texSlowest.length > 6) rec.texSlowest.length = 6;
    if (ms > 250) console.warn(`[warm] ${label}${isTail ? ' tail' : ''} slow texture ${ms} ms: ${r.name} ${r.w}x${r.h} ${r.type}`);
    if (!ctx.parallel && ms > capMs) { addStop(rec, (isTail ? 'tail slow ' : 'slow ') + r.name.slice(0, 40)); i++; break; }
    if (isTail) { await frameOrTimer(); await frameOrTimer(); tb = now(); }
    else if (gl) { await yieldTask(); tb = now(); }
    else if (now() - tb > 25) { await frameOrTimer(); tb = now(); }
  }
  return i;
}

// after the boot budget: the skipped (low-priority) variants, one per idle slot, 2 frames apart; then tail textures
function runTail(ctx, start, list, tStart, tailTimeout) {
  const { rec } = ctx;
  rec.tail = { state: 'waiting', from: start, compiled: 0, cached: 0, newPrograms: 0, failed: 0, step: start, texUploaded: 0, texFrom: tStart, ms: 0,
    sync: !!ctx.tailSync, syncSkipped: 0, syncStop: '', texDeferred: 0 };
  // R9c: no KHR -> tail textures are never uploaded here (R9b: first 1024 px tail upload 43 s -> context lost);
  // record them as deferred right away (first draw uploads them, if ever)
  if (!ctx.tailSync) {
    let n = 0;
    for (let k = tStart; k < list.length; k++) { const r = list[k]; if (!r.done && r.tier !== 'skip') { r.deferred = true; n++; } }
    rec.tail.texDeferred = n; rec.texDeferred += n;
    if (n) console.log(`[warm] ${ctx.label} tail textures off (no KHR_parallel_shader_compile): ${n} deferred to first draw · ?warmtail=1 restores R9b`);
  }
  const go = async () => {
    const t = now();
    rec.tail.state = 'running';
    const end = start < ctx.order.length ? await compileRun(ctx, start, t + tailTimeout, true) : start;
    rec.tail.state = 'textures';
    const tEnd = ctx.tailSync ? await upload(ctx, list, tStart, now() + ctx.tailTexBudget, true) : list.length;
    const texLeft = list.filter(r => !r.done).length;
    const left = ctx.order.length - end + (rec.tail.syncSkipped || 0);
    Object.assign(rec.tail, { state: 'done', to: end, left, texTo: tEnd, texLeft, ms: Math.round(now() - t) });
    rec.skipped = left; rec.texSkipped = texLeft;
    console.log(`[warm] ${ctx.label} tail done ${rec.tail.ms} ms · compiled ${rec.tail.compiled} cached ${rec.tail.cached} · left ${rec.tail.left}`
      + (ctx.tailSync ? '' : ` (no KHR: sync-skipped ${rec.tail.syncSkipped}${rec.tail.syncStop ? ', stop ' + rec.tail.syncStop : ''})`)
      + ` · textures +${rec.tail.texUploaded} (left ${texLeft}, deferred ${rec.texDeferred}${rec.texStop ? ', stop ' + rec.texStop : ''}) · programs ${progCount(ctx.renderer)}`);
  };
  const start2 = () => setTimeout(() => go().catch(e => { rec.tail.state = 'failed'; console.warn('[warm] tail', e); }), 3000);
  if (typeof requestIdleCallback === 'function') requestIdleCallback(start2, { timeout: 8000 }); else start2();
}

// pre-R9 path (small scenes / parallel compile available): whole scene in one compileAsync
function legacy(renderer, scene, camera, { timeout, textures, prepare, rec }) {
  const hidden = [];
  scene.traverse(o => { if (!o.visible) { hidden.push(o); o.visible = true; } });
  const texs = new Set();
  if (textures) scene.traverse(o => {
    for (const m of matsOf(o)) for (const k in m) { const t = m[k]; if (t && t.isTexture && !t.isRenderTargetTexture && t.image) texs.add(t); }
  });
  rec.textures = texs.size; rec.phase = 'compile';
  let p;
  try { p = prepare(() => (renderer.compileAsync ? renderer.compileAsync(scene, camera) : (renderer.compile(scene, camera), Promise.resolve()))); }
  catch (e) { p = Promise.resolve(); }
  for (const o of hidden) o.visible = false;
  const up = async () => {
    if (!renderer.initTexture) return 0;
    let n = 0, tb = now();
    for (const t of texs) {
      try { renderer.initTexture(t); n++; rec.texUploaded++; } catch (e) { }
      if (now() - tb > 25) { await frameWait(); tb = now(); }
    }
    return n;
  };
  const work = Promise.all([Promise.resolve(p).catch(() => {}), up()]);
  return Promise.race([work, new Promise(r => setTimeout(r, timeout))]);
}
