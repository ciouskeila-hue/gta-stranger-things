// tests/node_probe/measure_hopper.mjs
// Headless (no browser/DOM) numeric probe for the "双脚悬空" (feet airborne) and
// "头颈反折" (head/neck flip) issues reported by tests/anim_probe.js for Hopper in m04/m05.
//
// Loads the REAL web/hero-motion.js + web/motion-life.js modules (not reimplemented),
// parses the REAL hopper.glb skeleton via the REAL vendor GLTFLoader (texture loads are
// stubbed/no-op since we don't need pixels), retargets the REAL search/flashlight clips,
// drives createLife()/createHeroMotion() exactly like the game does per-frame, and samples:
//   - world-space vertical gap between the swing-foot and ground during loco (proxy for 双脚悬空)
//   - head-to-chest vector's "up" component (same formula as tests/anim_probe.js L119) during search+flashlight overlay
import fs from 'node:fs';

// ---- minimal browser-global polyfills (textures only; no skeleton/animation code needs these) ----
globalThis.self = globalThis;
globalThis.createImageBitmap = async () => { throw new Error('no-op (node probe, textures unused)'); };
globalThis.Image = class { constructor() {} };
// hero-motion.js's loadHeroMotions() calls GLTFLoader.loadAsync('motions/xxx/motion-only.glb'),
// a relative URL. Browsers resolve relative URLs against document.baseURI; Node's URL/Request
// need a base too. Fake a base so `new URL(relativeUrl)` inside three.js's FileLoader works,
// and point our fetch shim (below) at the real files on disk under web/.
globalThis.location = { href: 'http://localhost/web/' };

import * as THREE from '../../web/vendor/three.module.min.js';
const { GLTFLoader } = await import('../../web/vendor/addons/loaders/GLTFLoader.js');
const { createHeroMotion, loadHeroMotions, heroMotionsReady } = await import('../../web/hero-motion.js');

function loadGlbSync(path) {
  const buf = fs.readFileSync(path);
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  return new Promise((resolve, reject) => {
    new GLTFLoader().parse(ab, '', resolve, reject);
  });
}

// hero-motion.js's loadHeroMotions() uses GLTFLoader.loadAsync(url) which internally calls
// fetch(new Request(url, options)) directly inside three.module.min.js -- so our fetch override
// never even runs; `new Request('motions/x.glb')` throws first (relative URLs are invalid to the
// WHATWG Request/URL constructors without a base, and Node has no implicit document.baseURI).
// Fix: monkeypatch global Request itself to resolve relative input against a fake base before
// deferring to the real Request/fetch (which we also shim to read matching files off disk).
const BASE = 'http://localhost/web/';
const OrigRequest = globalThis.Request;
class PatchedRequest extends OrigRequest {
  constructor(input, init) {
    if (typeof input === 'string' && !/^https?:\/\//.test(input)) input = BASE + input.replace(/^\/+/, '');
    super(input, init);
  }
}
globalThis.Request = PatchedRequest;
globalThis.fetch = async (url) => {
  const urlStr = (url && typeof url === 'object' && 'url' in url) ? url.url : String(url);
  const rel = urlStr.replace(/^https?:\/\/[^/]*\/web\//, '').replace(/^\/+/, '');
  const diskPath = 'web/' + rel;
  const buf = fs.readFileSync(diskPath);
  return {
    ok: true, status: 200,
    arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
    blob: async () => buf,
    json: async () => JSON.parse(buf.toString('utf8')),
    text: async () => buf.toString('utf8'),
  };
};

console.log('Loading hero motion library (idle/walk/run/search/flashlight/...) from disk via fetch shim...');
await loadHeroMotions();
console.log('heroMotionsReady:', heroMotionsReady());

console.log('Parsing hopper.glb...');
const gltf = await loadGlbSync('web/assets/models/people/hopper.glb');
console.log('hopper.glb scenes:', gltf.scenes.length, 'animations:', gltf.animations.length);
let boneNames = [];
gltf.scene.traverse(o => { if (o.isBone) boneNames.push(o.name); });
console.log('bone count:', boneNames.length);
console.log('sample bone names:', boneNames.slice(0, 15).join(', '));

// createHeroMotion needs: model (the actual skinned mesh instance that will be posed+rendered)
// and targetScene (same scene graph, used to read rest pose / bone roles).
// In the game, `model` is a SkeletonUtils.clone() of the loaded gltf.scene (so the original
// gltf.scene stays pristine as the "rest pose" reference, and `model` is what gets posed).
const { clone: skeletonClone } = await import('../../web/vendor/addons/utils/SkeletonUtils.js');
const model = skeletonClone(gltf.scene);

// groundY: our probe stands Hopper on a flat ground at y=0 (matches typical level terrain locally).
const groundY = () => 0;

console.log('Creating hero motion (profile=mixamo -- hopper.glb bones are mixamorig*, confirmed by probe)...');
const motion = createHeroMotion(model, gltf.scene, 'mixamo', { groundY });
if (!motion) { console.log('createHeroMotion returned null -- profile/skeleton mismatch, cannot proceed.'); process.exit(1); }
console.log('createHeroMotion OK. life created:', !!motion.life);
console.log('actions available:', motion.actions.map(a => a.id + (a.ok ? '' : '(FAIL)')).join(', '));
console.log('retarget info (height-scaling ratio actually applied to Hopper):', JSON.stringify(motion.info));

// Resolve bone refs for measurement, using the ACTUAL mixamorig* names found in hopper.glb
// (role mapping matches hero-motion.js buildMixamo(): head, neck, spine chain, feet, legs).
const B = {};
for (const n of ['mixamorigHead', 'mixamorigNeck', 'mixamorigSpine2', 'mixamorigSpine1', 'mixamorigSpine',
                  'mixamorigLeftFoot', 'mixamorigRightFoot', 'mixamorigLeftToeBase', 'mixamorigRightToeBase',
                  'mixamorigLeftLeg', 'mixamorigRightLeg', 'mixamorigHips']) {
  model.traverse(o => { if (o.name === n) B[n] = o; });
}
console.log('resolved bones:', Object.keys(B).join(', '));
const headB = B.mixamorigHead, chestB = B.mixamorigSpine2 || B.mixamorigSpine1 || B.mixamorigSpine;
const footLB = B.mixamorigLeftFoot, footRB = B.mixamorigRightFoot;

const V = () => new THREE.Vector3();
const W = (b) => b.getWorldPosition(V());

function sampleOnce(label, dt) {
  motion.update(dt, 0 /* speed */);
}

async function run() {
  console.log('\n=== TEST A: idle (baseline sanity) ===');
  for (let i = 0; i < 30; i++) sampleOnce('warmup', 1/24);
  model.updateMatrixWorld(true);
  const headP = W(headB), chestP = W(chestB);
  console.log('head-chest up (idle, should be near 1.0):', ((headP.y - chestP.y) / headP.distanceTo(chestP)).toFixed(3));

  console.log('\n=== TEST B: search clip alone (no flashlight overlay) -- isolates the baked clip pose ===');
  motion.play('search');
  const rowsB = [];
  for (let i = 0; i < 160; i++) {
    const dt = 1/24;
    sampleOnce('search', dt);
    model.updateMatrixWorld(true);
    const hp = W(headB), cp = W(chestB);
    const up = (hp.y - cp.y) / Math.max(1e-6, hp.distanceTo(cp));
    rowsB.push({ t: +(i*dt).toFixed(2), up: +up.toFixed(3) });
  }
  const minUpB = Math.min(...rowsB.map(r => r.up));
  const flaggedB = rowsB.filter(r => r.up < 0.25).length;
  console.log('search-alone: min head-chest up =', minUpB.toFixed(3), '(flag threshold < 0.25)');
  console.log('search-alone: frames below 0.25 threshold:', flaggedB, '/', rowsB.length, '=> duration', (flaggedB/24).toFixed(2), 's');
  console.log('sample rows:', JSON.stringify(rowsB.filter((_, i) => i % 20 === 0)));

  console.log('\n=== TEST C: search clip + flashlight overlay simultaneously (the ACTUAL m04/m05 code path: hopper.overlay("flashlight") stays on while act() plays "search") ===');
  motion.play('search');
  motion.setOverlay('flashlight');
  const rowsC = [];
  for (let i = 0; i < 160; i++) {
    const dt = 1/24;
    sampleOnce('search+flashlight', dt);
    model.updateMatrixWorld(true);
    const hp = W(headB), cp = W(chestB);
    const up = (hp.y - cp.y) / Math.max(1e-6, hp.distanceTo(cp));
    rowsC.push({ t: +(i*dt).toFixed(2), up: +up.toFixed(3), ovW: +motion.overlayWeight.toFixed(3) });
  }
  const minUpC = Math.min(...rowsC.map(r => r.up));
  console.log('search+flashlight: min head-chest up =', minUpC.toFixed(3), '(flag threshold < 0.25)');
  console.log('sample rows:', JSON.stringify(rowsC.filter((_, i) => i % 10 === 0)));
  const flaggedFrames = rowsC.filter(r => r.up < 0.25).length;
  console.log('frames below 0.25 threshold:', flaggedFrames, '/', rowsC.length, '=> duration', (flaggedFrames/24).toFixed(2), 's');

  console.log('\n=== TEST D: loco (walk) foot airborne gap sampling ===');
  // anim_probe.js measures the *skinned sole mesh* lowest vertex relative to ground, not the
  // ankle bone -- ankle bones sit ~0.1-0.15m above ground by design (see motion-life.js comment
  // "脚踝骨离地 0.1-0.2 m 是正常的"). To approximate the sole-based measurement without a full
  // skinned-mesh evaluation, subtract each foot bone's REST-POSE height above the model's own
  // toe-plane (i.e. compare to standing-idle baseline) rather than raw world Y.
  motion.cancel();
  for (let i = 0; i < 40; i++) sampleOnce('settle', 1/24); // let search fade out
  // Baseline: idle standing still, record ankle height above ground as the "0 lift" reference.
  const baseRows = [];
  for (let i = 0; i < 48; i++) { motion.update(1/24, 0); model.updateMatrixWorld(true); baseRows.push({ l: W(footLB).y, r: W(footRB).y }); }
  const baseL = baseRows.reduce((a,r)=>a+r.l,0)/baseRows.length, baseR = baseRows.reduce((a,r)=>a+r.r,0)/baseRows.length;
  console.log('idle-standing ankle height baseline: footL=', baseL.toFixed(4), 'footR=', baseR.toFixed(4), '(this is the normal non-zero ankle-to-ground offset, not a bug)');
  const rowsD = [];
  for (let i = 0; i < 240; i++) {
    const dt = 1/24;
    motion.update(dt, 1.6); // walking speed
    model.updateMatrixWorld(true);
    const fl = W(footLB), fr = W(footRB);
    const dbg = motion.life && motion.life.debug;
    rowsD.push({ t: +(i*dt).toFixed(2), footL_lift: +(fl.y - baseL).toFixed(4), footR_lift: +(fr.y - baseR).toFixed(4),
      feet: dbg ? dbg.feet.map(f => ({ c: f.c, lock: f.lock, lw: f.lw })) : null });
  }
  // "stance" lift (near 0 or negative = foot planted) vs "swing" lift (positive, foot in the air --
  // this is the expected/normal walk-cycle swing height, NOT the bug). The bug signature in
  // anim_probe.js is >0.06m measured on a foot that the game's own IK/contact system believes is
  // PLANTED (contact>0.5), i.e. a foot that should be locked to the ground but is floating instead.
  const maxLift = Math.max(...rowsD.map(r => Math.max(r.footL_lift, r.footR_lift)));
  const minLift = Math.min(...rowsD.map(r => Math.min(r.footL_lift, r.footR_lift)));
  console.log('loco: swing-foot lift range relative to idle baseline (m): min=', minLift.toFixed(4), 'max=', maxLift.toFixed(4));
  // Isolate frames where the GAME'S OWN state says a foot is "locked"/planted yet its measured
  // lift is still > 0.06m -- THIS is the actual anim_probe.js bug signature, not ordinary swing height.
  const plantedButAirborne = [];
  for (const r of rowsD) {
    if (!r.feet) continue;
    const [L, R] = r.feet;
    if (L.lock && r.footL_lift > 0.06) plantedButAirborne.push({ t: r.t, side: 'L', lift: r.footL_lift, c: L.c });
    if (R.lock && r.footR_lift > 0.06) plantedButAirborne.push({ t: r.t, side: 'R', lift: r.footR_lift, c: R.c });
  }
  console.log('frames where game believes foot is LOCKED/planted yet measured lift > 0.06m (the real bug signature):', plantedButAirborne.length, '/', rowsD.length);
  console.log(JSON.stringify(plantedButAirborne.slice(0, 20)));
  console.log('sample rows (all, incl. normal swing):', JSON.stringify(rowsD.filter((_, i) => i % 24 === 0).map(r => ({t:r.t, footL_lift:r.footL_lift, footR_lift:r.footR_lift}))));
  console.log('\n=== TEST E: search -> idle fade-out tail (does "头颈反折" linger into the idle clip after search ends?) ===');
  console.log('NOTE: real m04/m05 code calls act(x,z,"search",2.6) -- i.e. only waits 2.6s before letting canMove=true again; the action itself keeps playing until speed>0.6 or its own natural fade based on duration (see hero-motion.js update(): leaving=true when curT > dur-FADE_OUT). We reproduce the ACTUAL 2.6s cutoff here, not a full clip play-through.');
  motion.play('search');
  const rowsE0 = [];
  for (let i = 0; i < Math.round(2.6*24); i++) {
    sampleOnce('search-run', 1/24);
    model.updateMatrixWorld(true);
    const hp = W(headB), cp = W(chestB);
    rowsE0.push(+((hp.y - cp.y) / Math.max(1e-6, hp.distanceTo(cp))).toFixed(3));
  }
  console.log('up value at the exact moment act() releases canMove (t=2.6s into search):', rowsE0[rowsE0.length-1], '(curve leading up to it:', JSON.stringify(rowsE0.filter((_,i)=>i%6===0)), ')');
  // From here the game does NOT explicitly cancel the action -- act() just flips L.canMove=true
  // and leaves the search one-shot to keep playing/fading on its own schedule (curT > dur-0.35 => leaving).
  const rowsE = [];
  for (let i = 0; i < 60; i++) {
    const dt = 1/24;
    sampleOnce('post-act-continue', dt);
    model.updateMatrixWorld(true);
    const hp = W(headB), cp = W(chestB);
    const up = (hp.y - cp.y) / Math.max(1e-6, hp.distanceTo(cp));
    rowsE.push({ t: +(2.6+i*dt).toFixed(2), up: +up.toFixed(3), playing: motion.playing, aw: +motion.weights.action.toFixed(2) });
  }
  console.log('rows after t=2.6s (action keeps playing on its own fade schedule, player regains control):', JSON.stringify(rowsE.filter((_,i)=>i%6===0)));
  const flaggedE = rowsE.filter(r => r.up < 0.25);
  console.log('frames below 0.25 after canMove=true (while classified clip may already read as something else once aw crosses below detection threshold):', flaggedE.length, '/', rowsE.length);
  console.log('\n=== TEST F: shinL/mixamorigLeftLeg single-frame rotation delta during search start (does setOverlay("flashlight") firing at the same time as play("search") cause a leg bone snap, matching the "骨骼跳帧 shinL ov=flashlight reach=0.00/0.00" log entries?) ===');
  // Re-create a fresh motion instance so earlier test runs don't leave residual state.
  const model2 = skeletonClone(gltf.scene);
  const motion2 = createHeroMotion(model2, gltf.scene, 'mixamo', { groundY });
  const shinLB2 = model2.getObjectByName('mixamorigLeftLeg');
  // Settle to idle first (as Hopper would be, walking/standing, before act() fires).
  for (let i = 0; i < 60; i++) motion2.update(1/24, 0);
  model2.updateMatrixWorld(true);
  let prevQ = shinLB2.quaternion.clone();
  const qAng = (a, b) => 2 * Math.acos(Math.min(1, Math.abs(a.dot(b)))) * 57.29578;
  // Now fire play('search') (act() does this) -- flashlight overlay was ALREADY on before this
  // (set at L1281/L1373 when entering the level phase), so setOverlay('flashlight') is NOT being
  // newly triggered simultaneously with play('search') in the real m04/m05 code -- it's already
  // steady-state ovW=1 when search starts. Reproduce exactly that: overlay already on, then play(search).
  motion2.setOverlay('flashlight');
  for (let i = 0; i < 48; i++) motion2.update(1/24, 0); // let overlay reach full weight first
  motion2.play('search');
  const rowsF = [];
  for (let i = 0; i < 48; i++) {
    const dt = 1/24;
    motion2.update(dt, 0);
    model2.updateMatrixWorld(true);
    const q = shinLB2.quaternion.clone();
    const angPerFrame = qAng(q, prevQ);
    const angNorm = angPerFrame * Math.min(1, 0.1 / Math.max(dt, 0.05)); // same normalization as anim_probe.js L106
    rowsF.push({ t: +(i*dt).toFixed(3), angNorm: +angNorm.toFixed(2) });
    prevQ = q;
  }
  const maxAngF = Math.max(...rowsF.map(r => r.angNorm));
  console.log('shinL rotation-delta (0.1s-normalized degrees) across play("search") while flashlight overlay already steady: max =', maxAngF.toFixed(1), '(bug-flag threshold is > 55)');
  console.log('rows:', JSON.stringify(rowsF));
  console.log('\n=== TEST G: the ACTUAL likely trigger -- player moves away right as act() releases canMove at 2.6s, forcing a fast (0.35s) fade-out of the "search" kneel pose back to locomotion while still bent over ===');
  const model3 = skeletonClone(gltf.scene);
  const motion3 = createHeroMotion(model3, gltf.scene, 'mixamo', { groundY });
  const headB3 = model3.getObjectByName('mixamorigHead'), chestB3 = model3.getObjectByName('mixamorigSpine2');
  for (let i = 0; i < 48; i++) motion3.update(1/24, 0);
  motion3.play('search');
  for (let i = 0; i < Math.round(2.6*24); i++) motion3.update(1/24, 0); // canMove=false window, standing still (speed=0)
  model3.updateMatrixWorld(true);
  console.log('up at t=2.6s (canMove regained):', ((W(headB3).y - W(chestB3).y) / W(headB3).distanceTo(W(chestB3))).toFixed(3));
  const rowsG = [];
  for (let i = 0; i < 48; i++) {
    const dt = 1/24;
    motion3.update(dt, 1.8); // player immediately walks away at 1.8 m/s -- the realistic case
    model3.updateMatrixWorld(true);
    const hp = W(headB3), cp = W(chestB3);
    const up = (hp.y - cp.y) / Math.max(1e-6, hp.distanceTo(cp));
    rowsG.push({ t: +(2.6+i*dt).toFixed(2), up: +up.toFixed(3), playing: motion3.playing, aw: +motion3.weights.action.toFixed(3) });
  }
  console.log('rows (player walks away immediately after canMove=true):', JSON.stringify(rowsG));
  const flaggedG = rowsG.filter(r => r.up < 0.25).length;
  console.log('frames below 0.25 while fading search->loco during an immediate walk-away:', flaggedG, '/', rowsG.length);
  console.log('\n=== TEST H: is <0.25 simply an unrealistic threshold for ANY kneeling animation (false-positive theory), or is "search" specifically more extreme than other kneel-ish clips like "pickup"? ===');
  const model4 = skeletonClone(gltf.scene);
  const motion4 = createHeroMotion(model4, gltf.scene, 'mixamo', { groundY });
  const headB4 = model4.getObjectByName('mixamorigHead'), chestB4 = model4.getObjectByName('mixamorigSpine2');
  for (let i = 0; i < 48; i++) motion4.update(1/24, 0);
  motion4.play('pickup');
  let minUpPickup = 1;
  for (let i = 0; i < 160; i++) {
    motion4.update(1/24, 0);
    model4.updateMatrixWorld(true);
    const up = (W(headB4).y - W(chestB4).y) / Math.max(1e-6, W(headB4).distanceTo(W(chestB4)));
    minUpPickup = Math.min(minUpPickup, up);
  }
  console.log('pickup (another kneel/bend-down oneShot) min head-chest up =', minUpPickup.toFixed(3), '-- if this ALSO goes well below 0.25, the threshold itself is too strict for any kneeling pose (false-positive-prone detector, not a Hopper-specific bug). If it stays near/above 0.25 while search dives to 0.06-0.15, "search" specifically is the more extreme clip.');
}

run().then(() => { console.log('\nDONE'); process.exit(0); }).catch(e => { console.error('ERROR', e); process.exit(1); });
