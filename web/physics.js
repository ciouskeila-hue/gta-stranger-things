// Rapier physics for the overworld.  (v3 — fixed-step accumulator, CCD defaults,
// momentum-derived contact impulses, pre-step hooks, numeric probe)
//
// Key contract with game.js (unchanged names, all old exports kept):
//   init(opts)                 build statics; resolve when the world is ready
//   moveCharacter(delta, dt)   advance the player capsule, return resolved feet
//   addStaticBox(min, max)     used when a building is spawned later
//   stepWorld(dt)              feed real frame time into the fixed-step accumulator
//   consumeStepped()           did physics advance this frame
//   castStatic / raycastDown / setPlayerPosition / worldRef / RAPIER / P_RADIUS / P_HALF
// New:
//   PHYS_HZ, PHYS_H, MAX_SUBSTEPS, BODY_DEFAULTS, applyBodyDefaults(desc, kind)
//   tagCollider(col, tag, threshold) / untagCollider(col)
//   trackGroup(key, bodies, kind) / untrackGroup(key)   momentum groups (a ragdoll = one group)
//   drainContacts()            per-collider-pair impulse since last drain (N·s, momentum-derived)
//   drainGroups()              per-group contact impulse VECTOR since last drain (N·s)
//   addPreStep(fn(h))          called before every fixed substep (springs, motors)
//   probe(opts) / trace(filter, steps) / traceDump()   numeric dumps for the reviewer
//   setPhysicsRate(hz)         60/90/120 for perf A/B; default 120
//
// v3 impulse model (fixes the v2 unit error: 0.113 kg @ 19 m/s read 30.15 N·s):
//   v2 summed Rapier's totalForceMagnitude()·h over every substep. That magnitude includes
//   solver terms that are not the body's momentum change, so the sum had no fixed scale.
//   v3 measures the momentum of every tracked group before and after each substep:
//     J_group = Σ m_i v_i(after) − Σ m_i (v_i(before) + g·h) / (1 + h·linDamp)
//   which is exactly the external contact impulse on the group (joint forces are internal and
//   cancel). Rapier's force magnitudes are only used as RATIOS to split J_group between the
//   pairs that touched the group in that substep, so any scale error in them cancels.
//   Rapier's own number is still reported as rawImpulse; probe().rapierScaleLastDrain = Σraw/Σimpulse.

import RAPIER from './vendor/rapier/rapier.mjs';

const G = -9.81;
export let PHYS_HZ = 120;            // fixed solver rate
export let PHYS_H = 1 / PHYS_HZ;     // 8.333 ms
export const MAX_SUBSTEPS = 4;       // 33.3 ms of sim per frame; below 30 fps the world slows instead of spiralling
const MAX_FRAME_DT = 0.25;           // s; tab-switch / breakpoint guard
const SNAP_EPS = 0.001;              // s; snaps 16.5–16.9 ms frames to exactly 2 substeps (no 1/3-step jitter)
const SOLVER_ITERS = 8;              // velocity iterations (ragdoll chains need ≥8 not to stretch)
const FRICTION_ITERS = 2;            // extra friction iterations
const CCD_SUBSTEPS = 2;              // CCD sub-iterations per step (if the Rapier build exposes it)
const AUTO_DRAIN_CLEAR = 600;        // frames (10 s @60): accumulators cleared only if nobody drains them

let world = null;
let controller = null;
let playerBody = null;
let playerCollider = null;
let eventQueue = null;
let terrainHeight = () => 0;
let queriesDirty = false;
let queryPath = 'none';

// Player capsule: 0.34 m radius, 1.1 m between cap centers, 1.78 m tall.
const P_RADIUS = 0.34;
const P_HALF = 0.55;
const FEET_OFFSET = P_RADIUS + P_HALF;
const GROUND_CLEARANCE = 0.02;
const WORLD_FLOOR_EXTENT = 5000;

// 碰撞组（高 16 位 = 所属组，低 16 位 = 和哪些组碰）。静态世界保持默认的全部位。
export const GROUP_RAGDOLL = (0x0002 << 16) | 0x0009;
export const GROUP_DEBRIS = (0x0008 << 16) | 0x000b;
const GROUP_PLAYER = (0x0004 << 16) | 0x0001;
const QUERY_STATIC = (0x0001 << 16) | 0x0001;
let stepped = false;

// ---------------------------------------------------------------- body defaults
export const BODY_DEFAULTS = {
  ragdoll: { linDamp: 0.04, angDamp: 0.9, ccd: true, canSleep: true, addIters: 4, threshold: 400 },
  prop:    { linDamp: 0.08, angDamp: 0.35, ccd: true, canSleep: true, addIters: 0, thresholdPerKg: 30 },
  debris:  { linDamp: 0.15, angDamp: 0.6, ccd: false, canSleep: true, addIters: 0, threshold: 0 },
};
export function applyBodyDefaults(desc, kind = 'prop') {
  const d = BODY_DEFAULTS[kind] || BODY_DEFAULTS.prop;
  desc.setLinearDamping(d.linDamp).setAngularDamping(d.angDamp).setCcdEnabled(d.ccd);
  try { desc.setCanSleep(d.canSleep); } catch (e) {}
  if (d.addIters) { try { desc.setAdditionalSolverIterations?.(d.addIters); } catch (e) {} }
  return desc;
}

// ---------------------------------------------------------------- tags, groups
const tags = new Map();          // collider handle -> tag { kind, part?, group?, ... }
const groups = new Map();        // group key -> group record
const STATIC_TAG = Object.freeze({ kind: 'static' });

function makeGroup(key, bodies, kind) {
  return { key, kind, bodies, damp: (BODY_DEFAULTS[kind] || BODY_DEFAULTS.prop).linDamp,
    armed: false, M: 0, fx: 0, fy: 0, fz: 0, Fsum: 0, mark: -1, dpx: 0, dpy: 0, dpz: 0,
    Px: 0, Py: 0, Pz: 0, steps: 0, peak: 0 };
}
export function trackGroup(key, bodies, kind = 'prop') {
  if (key && bodies && bodies.length) groups.set(key, makeGroup(key, bodies.slice(), kind));
}
export function untrackGroup(key) { groups.delete(key); }

// tag.group: shared key for multi-body owners (ragdoll). If absent, a dynamic-capable
// collider gets its own single-body group automatically (props, test balls).
export function tagCollider(col, tag, threshold = 0) {
  if (!col || !tag) return;
  tags.set(col.handle, tag);
  if (tag.kind === 'static' || tag.kind === 'player') return;
  try {
    col.setActiveEvents(RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS);
    col.setContactForceEventThreshold(threshold);
  } catch (e) {}
  if (tag.group == null) {
    const b = col.parent?.();
    if (b) { tag.group = tag; trackGroup(tag, [b], tag.kind); }
  }
}
export function untagCollider(col) {
  if (!col) return;
  const t = tags.get(col.handle);
  if (t && t.group === t) groups.delete(t);
  tags.delete(col.handle);
}

// momentum the group would have after this substep with no contacts (gravity + linear damping)
function snapshotGroups(h) {
  for (const g of groups.values()) {
    let fx = 0, fy = 0, fz = 0, M = 0;
    for (const b of g.bodies) {
      let dyn = false;
      try { dyn = !b.isFixed() && !b.isKinematic(); } catch (e) { dyn = false; }
      if (!dyn) continue;
      const m = b.mass();
      M += m;
      if (b.isSleeping()) continue;                 // sleeping bodies get no gravity this step
      const v = b.linvel(), k = m / (1 + h * g.damp);
      fx += v.x * k; fy += (v.y + G * h) * k; fz += v.z * k;
    }
    g.armed = M > 0; g.M = M; g.fx = fx; g.fy = fy; g.fz = fz; g.Fsum = 0;
  }
}
function groupMomentumChange(g) {
  let px = 0, py = 0, pz = 0;
  for (const b of g.bodies) {
    let dyn = false;
    try { dyn = !b.isFixed() && !b.isKinematic(); } catch (e) { dyn = false; }
    if (!dyn) continue;
    const m = b.mass(), v = b.linvel();
    px += m * v.x; py += m * v.y; pz += m * v.z;
  }
  g.dpx = px - g.fx; g.dpy = py - g.fy; g.dpz = pz - g.fz;
  const L = Math.hypot(g.dpx, g.dpy, g.dpz);
  g.Px += g.dpx; g.Py += g.dpy; g.Pz += g.dpz; g.steps++;
  if (L > g.peak) g.peak = L;
}
function groupOf(t) {
  if (!t || t.group == null) return null;
  const g = groups.get(t.group);
  return g && g.armed ? g : null;
}

// ---------------------------------------------------------------- contact events
const pairs = new Map();         // "h1|h2" -> accumulator
let framesSinceDrain = 0;
const evBuf = [];
let evN = 0;
const touched = [];
function collect(e) {
  const h1 = e.collider1(), h2 = e.collider2();
  let r = evBuf[evN];
  if (!r) r = evBuf[evN] = { lo: 0, hi: 0, F: 0, maxF: 0, dx: 0, dy: 0, dz: 0, tA: null, tB: null, gA: null, gB: null };
  r.lo = h1 < h2 ? h1 : h2; r.hi = h1 < h2 ? h2 : h1;
  r.F = e.totalForceMagnitude(); r.maxF = e.maxForceMagnitude();
  try { const d = e.maxForceDirection(); r.dx = d.x; r.dy = d.y; r.dz = d.z; } catch (err) { r.dx = r.dy = r.dz = 0; }
  r.tA = tags.get(r.lo) || STATIC_TAG; r.tB = tags.get(r.hi) || STATIC_TAG;
  r.gA = groupOf(r.tA); r.gB = groupOf(r.tB);
  if (r.gA && r.gA === r.gB) return;              // self-contact of one owner: internal
  evN++;
}
function attribute(h) {
  touched.length = 0;
  for (let i = 0; i < evN; i++) {
    const r = evBuf[i];
    for (const g of [r.gA, r.gB]) {
      if (!g) continue;
      if (g.mark !== stats.steps) { g.mark = stats.steps; g.Fsum = 0; touched.push(g); }
      g.Fsum += r.F;
    }
  }
  for (const g of touched) groupMomentumChange(g);
  for (let i = 0; i < evN; i++) {
    const r = evBuf[i];
    const key = r.lo + '|' + r.hi;
    let p = pairs.get(key);
    if (!p) {
      p = { handleA: r.lo, handleB: r.hi, tagA: r.tA, tagB: r.tB, impulse: 0, impactImpulse: 0, rawImpulse: 0,
        peak: 0, maxForce: 0, steps: 0, dir: { x: 0, y: 0, z: 0 }, vecA: { x: 0, y: 0, z: 0 }, vecB: { x: 0, y: 0, z: 0 }, source: 'momentum' };
      pairs.set(key, p);
    }
    let J = 0, W = 0, n = 0;
    for (let s = 0; s < 2; s++) {
      const g = s ? r.gB : r.gA;
      if (!g || g.Fsum <= 0) continue;
      const share = r.F / g.Fsum;
      const jx = g.dpx * share, jy = g.dpy * share, jz = g.dpz * share;
      const v = s ? p.vecB : p.vecA;
      v.x += jx; v.y += jy; v.z += jz;
      J += Math.hypot(jx, jy, jz);
      W += g.M * 9.81 * h * share;                 // weight-support part of this step's impulse
      n++;
    }
    if (n) { J /= n; W /= n; } else { J = r.F * h; p.source = 'raw'; }
    p.impulse += J;
    p.impactImpulse += Math.max(0, J - W);
    p.rawImpulse += r.F * h;
    p.steps++;
    if (J > p.peak) { p.peak = J; p.maxForce = r.maxF; p.dir.x = r.dx; p.dir.y = r.dy; p.dir.z = r.dz; }
  }
}

// One record per collider pair that exceeded its force threshold since the last drain:
//   impulse        N·s  momentum-derived, summed over substeps (includes weight support while resting)
//   impactImpulse  N·s  same with the weight-support part (M·g·h per substep) removed
//   rawImpulse     N·s  Rapier totalForceMagnitude·h summed (diagnostic only — v2 used this)
//   vecA / vecB    N·s  impulse vector received by side A / B (only for tracked groups)
//   peak (N·s, one substep), maxForce (N, Rapier), steps, dir, source ('momentum' | 'raw')
let lastDrain = { count: 0, maxImpulse: 0, maxImpact: 0, rapierScale: null };
export function drainContacts() {
  const out = [...pairs.values()];
  pairs.clear();
  framesSinceDrain = 0;
  let mi = 0, mp = 0, sr = 0, sm = 0;
  for (const r of out) {
    if (r.impulse > mi) mi = r.impulse;
    if (r.impactImpulse > mp) mp = r.impactImpulse;
    if (r.source === 'momentum') { sr += r.rawImpulse; sm += r.impulse; }
  }
  lastDrain = { count: out.length, maxImpulse: mi, maxImpact: mp, rapierScale: sm > 1e-6 ? sr / sm : null };
  return out;
}
// Per tracked group: total contact impulse vector P (N·s) over the substeps in which the
// group had a reported contact, the number of those substeps, and the group mass.
export function drainGroups() {
  const out = [];
  for (const g of groups.values()) {
    if (!g.steps) continue;
    out.push({ key: g.key, kind: g.kind, M: g.M, P: { x: g.Px, y: g.Py, z: g.Pz }, steps: g.steps, h: PHYS_H, peak: g.peak });
    g.Px = g.Py = g.Pz = 0; g.steps = 0; g.peak = 0;
  }
  return out;
}

// ---------------------------------------------------------------- pre-step hooks
const preStep = new Set();
export function addPreStep(fn) { preStep.add(fn); return () => preStep.delete(fn); }

// ---------------------------------------------------------------- stats / trace
const stats = { steps: 0, frames: 0, lastSubsteps: 0, droppedSec: 0, stepMsAvg: 0, stepMsMax: 0, frameMsAvg: 0 };
let traceRec = null;

function capsulePosition(x, feetY, z) {
  return { x, y: Math.max(feetY, terrainHeight(x, z) + GROUND_CLEARANCE) + FEET_OFFSET, z };
}
function setIntegration(name, value) {
  try { if (name in world) world[name] = value; } catch (e) {}
  try { const ip = world.integrationParameters; if (ip && name in ip) ip[name] = value; } catch (e) {}
}
function getIntegration(name) {
  try { if (name in world) return world[name]; } catch (e) {}
  try { const ip = world.integrationParameters; if (ip && name in ip) return ip[name]; } catch (e) {}
  return null;
}

export async function init(opts = {}) {
  await RAPIER.init();
  world = new RAPIER.World({ x: 0, y: G, z: 0 });
  eventQueue = new RAPIER.EventQueue(true);
  terrainHeight = opts.terrain?.heightAt ?? (() => 0);
  queriesDirty = true;
  world.timestep = PHYS_H;
  setIntegration('numSolverIterations', SOLVER_ITERS);
  setIntegration('numAdditionalFrictionIterations', FRICTION_ITERS);
  setIntegration('maxCcdSubsteps', CCD_SUBSTEPS);

  controller = world.createCharacterController(GROUND_CLEARANCE);
  controller.enableAutostep(0.35, 0.2, true);
  controller.enableSnapToGround(0.4);
  controller.setMaxSlopeClimbAngle((50 * Math.PI) / 180);
  controller.setMinSlopeSlideAngle((38 * Math.PI) / 180);
  controller.setApplyImpulsesToDynamicBodies(true);

  const start = opts.start || { x: 0, y: 1, z: 0 };
  const position = capsulePosition(start.x, start.y, start.z);
  playerBody = world.createRigidBody(
    RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(position.x, position.y, position.z)
  );
  playerCollider = world.createCollider(RAPIER.ColliderDesc.capsule(P_HALF, P_RADIUS), playerBody);
  playerCollider.setCollisionGroups(GROUP_PLAYER);
  tags.set(playerCollider.handle, { kind: 'player' });

  const geometry = opts.terrain?.geometry;
  if (geometry) {
    const terrain = world.createCollider(RAPIER.ColliderDesc.trimesh(
      geometry.getAttribute('position').array,
      Uint32Array.from(geometry.index.array),
      RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES,
    ));
    tags.set(terrain.handle, STATIC_TAG);
    geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox;
    const edge = WORLD_FLOOR_EXTENT;
    addStaticBox(-edge, -1, -edge, min.x, 0, edge);
    addStaticBox(max.x, -1, -edge, edge, 0, edge);
    addStaticBox(min.x, -1, -edge, max.x, 0, min.z);
    addStaticBox(min.x, -1, max.z, max.x, 0, edge);
  } else {
    const edge = WORLD_FLOOR_EXTENT;
    addStaticBox(-edge, -1, -edge, edge, 0, edge);
  }
  return { version: RAPIER.version(), hz: PHYS_HZ, maxSubsteps: MAX_SUBSTEPS };
}

export function addStaticBox(minX, minY, minZ, maxX, maxY, maxZ) {
  if (!world) return null;
  const hx = (maxX - minX) / 2, hy = (maxY - minY) / 2, hz = (maxZ - minZ) / 2;
  if (hx <= 0 || hy <= 0 || hz <= 0) return null;
  const body = world.createRigidBody(
    RAPIER.RigidBodyDesc.fixed().setTranslation((minX + maxX) / 2, (minY + maxY) / 2, (minZ + maxZ) / 2)
  );
  queriesDirty = true;
  const col = world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz), body);
  tags.set(col.handle, STATIC_TAG);
  return col;
}

export function isReady() { return !!world && !!controller; }

// Refresh scene queries without simulating when the build supports it; otherwise run one
// real fixed step and charge it to the accumulator so simulated time stays equal to wall time.
function refreshQueries() {
  if (!queriesDirty) return;
  queriesDirty = false;
  if (typeof world.propagateModifiedBodyPositionsToColliders === 'function'
    && typeof world.updateSceneQueries === 'function') {
    world.propagateModifiedBodyPositionsToColliders();
    world.updateSceneQueries();
    queryPath = 'updateSceneQueries';
    return;
  }
  queryPath = 'chargedStep';
  runStep();
  acc -= PHYS_H;
}

export function moveCharacter(delta, dt = 1 / 60) {
  if (!world || !controller) return null;
  refreshQueries();
  controller.computeColliderMovement(playerCollider, delta, undefined, GROUP_PLAYER);
  const mv = controller.computedMovement();
  const t = playerBody.translation();
  const targetY = t.y + mv.y;
  const position = capsulePosition(t.x + mv.x, targetY - FEET_OFFSET, t.z + mv.z);
  const grounded = delta.y <= 0 && (controller.computedGrounded() || position.y > targetY);
  playerBody.setNextKinematicTranslation(position);
  const n = stepWorld(dt);
  if (n === 0) {
    // Frame shorter than one substep (≥120 Hz displays): teleport so this frame's motion is kept.
    playerBody.setTranslation(position, true);
    queriesDirty = true;
    return { x: position.x, y: position.y, z: position.z, feetY: position.y - FEET_OFFSET, grounded };
  }
  const nt = playerBody.translation();
  return { x: nt.x, y: nt.y, z: nt.z, feetY: nt.y - FEET_OFFSET, grounded };
}

function runStep() {
  const h = PHYS_H;
  for (const fn of preStep) fn(h);
  snapshotGroups(h);                 // after the hooks: their impulses are not counted as contact
  world.step(eventQueue);
  evN = 0;
  eventQueue.drainContactForceEvents(collect);
  if (evN) attribute(h);
  eventQueue.clear?.();
  stats.steps++;
  if (traceRec) traceSample();
}

let acc = 0;
export function stepWorld(dt) {
  if (!world) return 0;
  dt = Math.min(Math.max(dt || 0, 0), MAX_FRAME_DT);
  acc += dt;
  const snapped = Math.round(acc / PHYS_H) * PHYS_H;
  if (Math.abs(acc - snapped) < SNAP_EPS) acc = snapped;
  world.timestep = PHYS_H;
  let n = 0;
  const t0 = performance.now();
  while (acc >= PHYS_H - 1e-9 && n < MAX_SUBSTEPS) {
    runStep();
    acc -= PHYS_H;
    n++;
  }
  if (n === MAX_SUBSTEPS && acc >= PHYS_H) {
    const keep = acc % PHYS_H;
    stats.droppedSec += acc - keep;
    acc = keep;
  }
  const ms = performance.now() - t0;
  if (n) {
    const per = ms / n;
    stats.stepMsAvg += (per - stats.stepMsAvg) * 0.05;
    stats.stepMsMax = Math.max(stats.stepMsMax * 0.995, per);
  }
  stats.frameMsAvg += (ms - stats.frameMsAvg) * 0.05;
  stats.frames++;
  stats.lastSubsteps = n;
  if (++framesSinceDrain > AUTO_DRAIN_CLEAR) {
    pairs.clear();
    for (const g of groups.values()) { g.Px = g.Py = g.Pz = 0; g.steps = 0; g.peak = 0; }
    framesSinceDrain = 0;
  }
  stepped = true;
  return n;
}
export function consumeStepped() { const s = stepped; stepped = false; return s; }

export function setPhysicsRate(hz) {
  PHYS_HZ = Math.max(30, Math.min(240, hz | 0));
  PHYS_H = 1 / PHYS_HZ;
  if (world) world.timestep = PHYS_H;
  acc = 0;
  return PHYS_HZ;
}

export function castStatic(ox, oy, oz, dx, dy, dz, maxToi) {
  if (!world) return null;
  refreshQueries();
  const ray = new RAPIER.Ray({ x: ox, y: oy, z: oz }, { x: dx, y: dy, z: dz });
  const hit = world.castRayAndGetNormal(ray, maxToi, true, undefined, QUERY_STATIC);
  if (!hit) return null;
  const t = hit.timeOfImpact;
  return { x: ox + dx * t, y: oy + dy * t, z: oz + dz * t, nx: hit.normal.x, ny: hit.normal.y, nz: hit.normal.z, toi: t };
}

// swept sphere vs static geometry (thrown-body landing prediction). Same filter as castStatic.
let _ball = null, _ballR = -1;
export function castStaticBall(ox, oy, oz, dx, dy, dz, maxToi, r) {
  if (!world) return null;
  refreshQueries();
  if (r !== _ballR) { _ball = new RAPIER.Ball(r); _ballR = r; }
  const hit = world.castShape({ x: ox, y: oy, z: oz }, { x: 0, y: 0, z: 0, w: 1 }, { x: dx, y: dy, z: dz }, _ball,
    0, maxToi, false, undefined, QUERY_STATIC);
  if (!hit) return null;
  const t = hit.time_of_impact ?? hit.timeOfImpact ?? hit.toi;
  if (!Number.isFinite(t)) return null;
  const n = hit.normal2 || hit.normal1 || { x: 0, y: 1, z: 0 };
  return { x: ox + dx * t, y: oy + dy * t, z: oz + dz * t, nx: -n.x, ny: Math.abs(n.y), nz: -n.z, toi: t };
}

export function setPlayerPosition(x, y, z) {
  if (!playerBody) return;
  const position = capsulePosition(x, y, z);
  playerBody.setTranslation(position, true);
  playerBody.setNextKinematicTranslation(position);
  queriesDirty = true;
}

export function raycastDown(x, y, z, maxToi = 100) {
  if (!world) return null;
  refreshQueries();
  const ray = new RAPIER.Ray({ x, y, z }, { x: 0, y: -1, z: 0 });
  const hit = world.castRay(ray, maxToi, true, undefined, QUERY_STATIC);
  return hit ? y - hit.timeOfImpact : null;
}

// ---------------------------------------------------------------- probe
const r3 = v => [+v.x.toFixed(3), +v.y.toFixed(3), +v.z.toFixed(3)];
function bodyTag(b) {
  try { const n = b.numColliders(); for (let i = 0; i < n; i++) { const c = b.collider(i); const t = c && tags.get(c.handle); if (t) return t; } } catch (e) {}
  return null;
}
function bodyKind(b) { return b.isFixed() ? 'fixed' : b.isKinematic() ? 'kinematic' : 'dynamic'; }
export function probe(opts = {}) {
  if (!world) return { ready: false };
  const out = {
    ready: true, rapier: RAPIER.version(), hz: PHYS_HZ, h: +PHYS_H.toFixed(6), maxSubsteps: MAX_SUBSTEPS,
    accumulator: +acc.toFixed(5), lastSubsteps: stats.lastSubsteps, steps: stats.steps, frames: stats.frames,
    droppedSec: +stats.droppedSec.toFixed(4), stepMsAvg: +stats.stepMsAvg.toFixed(3), stepMsMax: +stats.stepMsMax.toFixed(3),
    physMsPerFrameAvg: +stats.frameMsAvg.toFixed(3), queryPath,
    solverIterations: getIntegration('numSolverIterations'), frictionIterations: getIntegration('numAdditionalFrictionIterations'),
    ccdSubsteps: getIntegration('maxCcdSubsteps'), preStepHooks: preStep.size, trackedGroups: groups.size,
    contactsLastDrain: lastDrain.count, maxImpulseLastDrain: +lastDrain.maxImpulse.toFixed(3),
    maxImpactLastDrain: +lastDrain.maxImpact.toFixed(3),
    rapierScaleLastDrain: lastDrain.rapierScale === null ? null : +lastDrain.rapierScale.toFixed(3),
    pendingPairs: pairs.size, bodies: [],
  };
  const limit = opts.limit ?? 200;
  world.bodies.forEach(b => {
    if (out.bodies.length >= limit) return;
    if (b.isFixed() && !opts.fixed) return;
    const tag = bodyTag(b);
    if (opts.kind && (!tag || tag.kind !== opts.kind)) return;
    const t = b.translation(), v = b.linvel(), w = b.angvel();
    out.bodies.push({
      handle: b.handle, type: bodyKind(b), tag: tag ? tag.kind : null, part: tag?.part ?? null,
      owner: tag?.rd?.owner?.name ?? tag?.rd?.owner?.id ?? tag?.ownerName ?? null,
      sleeping: b.isSleeping(), ccd: b.isCcdEnabled?.() ?? null, mass: +b.mass().toFixed(3),
      pos: r3(t), linvel: r3(v), angvel: r3(w), speed: +Math.hypot(v.x, v.y, v.z).toFixed(3),
    });
  });
  out.dynamicCount = out.bodies.filter(b => b.type === 'dynamic').length;
  return out;
}

export function trace(filter = {}, steps = 600) {
  traceRec = { filter, left: steps, rows: [] };
  return true;
}
let lastTrace = null;
function traceSample() {
  const tr = traceRec;
  world.bodies.forEach(b => {
    if (b.isFixed()) return;
    const tag = bodyTag(b);
    if (tr.filter.kind && (!tag || tag.kind !== tr.filter.kind)) return;
    const t = b.translation(), v = b.linvel();
    tr.rows.push([stats.steps, b.handle, tag?.part ?? '', +t.x.toFixed(3), +t.y.toFixed(3), +t.z.toFixed(3),
      +Math.hypot(v.x, v.y, v.z).toFixed(2), +(t.y - terrainHeight(t.x, t.z)).toFixed(3)]);
  });
  if (--tr.left <= 0) { lastTrace = tr; traceRec = null; }
}
export function traceDump() {
  const tr = traceRec || lastTrace;
  if (!tr) return null;
  let minH = Infinity;
  for (const r of tr.rows) if (r[7] < minH) minH = r[7];
  return { columns: ['step', 'body', 'part', 'x', 'y', 'z', 'speed', 'hAboveTerrain'], minHeightAboveTerrain: minH, rows: tr.rows };
}

export { RAPIER, P_RADIUS, P_HALF };
export function worldRef() { return world; }
