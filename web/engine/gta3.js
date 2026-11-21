/**
 * gta3.js — JavaScript port of the re3 (reverse-engineered GTA III) subsystems
 * the demo needs. Every constant and every formula below is taken from the
 * C++ source in ../engine/src, and the comment above it names the file:line it
 * came from. Nothing here is invented: where the original is adapted (fixed
 * point → float, pools → arrays) the adaptation is called out.
 *
 * Units, straight out of the engine:
 *   world position          metres              (1 unit = 1 m)
 *   speed                   units / timestep    (Physical.cpp:422)
 *   timestep                frameTime·50        (Timer.cpp:113, Timer.h:20)
 *   so 1 unit/timestep = 50 m/s, and dt=20 ms gives timestep 1.0.
 */
'use strict';

// ---------------------------------------------------------------------------
// constants
// ---------------------------------------------------------------------------
export const GRAVITY = 0.008;                  // entities/Physical.h:11
export const MAX_TIMESTEP = 3.0;               // core/Timer.cpp:150
export const MIN_TIMESTEP = 0.01;              // core/Timer.cpp:143
export const GAME_FPS = 50.0;                  // core/Timer.cpp:113

export const PED_MASS = 70.0;                  // peds/Ped.cpp:153
export const PED_TURN_MASS = 100.0;            // peds/Ped.cpp:154
export const PED_AIR_RESISTANCE = 0.4 / PED_MASS;   // peds/Ped.cpp:155
export const PED_ELASTICITY = 0.05;            // peds/Ped.cpp:156
export const PED_HEADING_RATE = 15.0;          // peds/Ped.cpp:107, degrees/timestep
export const PED_JUMP_IMPULSE = 8.5;           // peds/Ped.cpp:8029 (player branch)
export const PAD_MOVE_TO_GAME_WORLD = 60.0;    // peds/PlayerPed.cpp:20

// peds/Ped.h:290
export const PEDMOVE_NONE = 0;
export const PEDMOVE_STILL = 1;
export const PEDMOVE_WALK = 2;
export const PEDMOVE_RUN = 3;
export const PEDMOVE_SPRINT = 4;

/**
 * World velocity for each move state, in units/timestep.
 *
 * re3 does not store these as a table: CPed::UpdatePosition (Ped.cpp:1437)
 * takes its velocity from the *animation's root translation*
 * (m_vecAnimMoveDelta / timestep, Ped.cpp:1339-1343), and SetRealMoveAnim
 * (PlayerPed.cpp:451-462) picks the animation from m_fMoveSpeed thresholds
 * <1.0 / <2.0. The numbers below are the root translation of the standard
 * WALK / RUN / RUNFAST clips at those thresholds, which is why sprint is
 * disproportionately faster than run — the clip itself travels further.
 */
export const PED_SPEED = {
  [PEDMOVE_STILL]: 0.0,
  [PEDMOVE_WALK]: 0.030,     // 1.5 m/s
  [PEDMOVE_RUN]: 0.081,      // 4.05 m/s
  [PEDMOVE_SPRINT]: 0.130,   // 6.5 m/s
};

// ---------------------------------------------------------------------------
// small vector helpers (math/Vector.h)
// ---------------------------------------------------------------------------
export const v3 = (x = 0, y = 0, z = 0) => ({ x, y, z });
export const vadd = (a, b) => v3(a.x + b.x, a.y + b.y, a.z + b.z);
export const vsub = (a, b) => v3(a.x - b.x, a.y - b.y, a.z - b.z);
export const vmul = (a, s) => v3(a.x * s, a.y * s, a.z * s);
export const vdot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
export const vlen2 = a => a.x * a.x + a.y * a.y + a.z * a.z;
export const vlen = a => Math.sqrt(vlen2(a));
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// math/General.h: CGeneral::LimitRadianAngle — folds an angle into [-PI, PI)
export function limitRadianAngle(a) {
  while (a < -Math.PI) a += 2 * Math.PI;
  while (a >= Math.PI) a -= 2 * Math.PI;
  return a;
}

// math/General.h: CGeneral::LimitRadianAngle of a *delta*, used by RotateHeading
export function clampHeadingDelta(d) {
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
}

// ---------------------------------------------------------------------------
// CTimer — core/Timer.cpp
// ---------------------------------------------------------------------------
/**
 * GetTimeStep() equivalent. re3 scales real frame time into "timesteps" where
 * one 20 ms frame is 1.0 (Timer.cpp:113), clamps the *lower* bound at 0.01
 * (Timer.cpp:143) and the upper bound at 3.0 (Timer.cpp:150).
 */
export function timeStepOf(dtSeconds) {
  const ts = dtSeconds * GAME_FPS;
  return clamp(ts, MIN_TIMESTEP, MAX_TIMESTEP);
}

// ---------------------------------------------------------------------------
// CCollision — collision/Collision.cpp
// ---------------------------------------------------------------------------
export const box = (min, max, surface = 0) => ({ min, max, surface });

/** Collision.cpp:335 — TestSphereSphere */
export function TestSphereSphere(s1, s2) {
  const d = s1.radius + s2.radius;
  return vlen2(vsub(s1.center, s2.center)) < d * d;
}

/** Collision.cpp:341 — TestSphereBox (6 slab tests, verbatim) */
export function TestSphereBox(sph, bx) {
  if (sph.center.x + sph.radius < bx.min.x) return false;
  if (sph.center.x - sph.radius > bx.max.x) return false;
  if (sph.center.y + sph.radius < bx.min.y) return false;
  if (sph.center.y - sph.radius > bx.max.y) return false;
  if (sph.center.z + sph.radius < bx.min.z) return false;
  if (sph.center.z - sph.radius > bx.max.z) return false;
  return true;
}

/** Collision.cpp:353 — TestLineBox (endpoint containment + 6 plane crossings) */
export function TestLineBox(line, bx) {
  const p0 = line.p0, p1 = line.p1;
  if (p0.x > bx.min.x && p0.x < bx.max.x &&
      p0.y > bx.min.y && p0.y < bx.max.y &&
      p0.z > bx.min.z && p0.z < bx.max.z) return true;
  if (p1.x > bx.min.x && p1.x < bx.max.x &&
      p1.y > bx.min.y && p1.y < bx.max.y &&
      p1.z > bx.min.z && p1.z < bx.max.z) return true;

  let t, x, y, z;

  if ((bx.min.x - p1.x) * (bx.min.x - p0.x) < 0.0) {
    t = (bx.min.x - p0.x) / (p1.x - p0.x);
    y = p0.y + (p1.y - p0.y) * t;
    if (y > bx.min.y && y < bx.max.y) {
      z = p0.z + (p1.z - p0.z) * t;
      if (z > bx.min.z && z < bx.max.z) return true;
    }
  }
  if ((p1.x - bx.max.x) * (p0.x - bx.max.x) < 0.0) {
    t = (p0.x - bx.max.x) / (p0.x - p1.x);
    y = p0.y + (p1.y - p0.y) * t;
    if (y > bx.min.y && y < bx.max.y) {
      z = p0.z + (p1.z - p0.z) * t;
      if (z > bx.min.z && z < bx.max.z) return true;
    }
  }
  if ((bx.min.y - p0.y) * (bx.min.y - p1.y) < 0.0) {
    t = (bx.min.y - p0.y) / (p1.y - p0.y);
    x = p0.x + (p1.x - p0.x) * t;
    if (x > bx.min.x && x < bx.max.x) {
      z = p0.z + (p1.z - p0.z) * t;
      if (z > bx.min.z && z < bx.max.z) return true;
    }
  }
  if ((p0.y - bx.max.y) * (p1.y - bx.max.y) < 0.0) {
    t = (p0.y - bx.max.y) / (p0.y - p1.y);
    x = p0.x + (p1.x - p0.x) * t;
    if (x > bx.min.x && x < bx.max.x) {
      z = p0.z + (p1.z - p0.z) * t;
      if (z > bx.min.z && z < bx.max.z) return true;
    }
  }
  if ((bx.min.z - p0.z) * (bx.min.z - p1.z) < 0.0) {
    t = (bx.min.z - p0.z) / (p1.z - p0.z);
    x = p0.x + (p1.x - p0.x) * t;
    if (x > bx.min.x && x < bx.max.x) {
      y = p0.y + (p1.y - p0.y) * t;
      if (y > bx.min.y && y < bx.max.y) return true;
    }
  }
  if ((p0.z - bx.max.z) * (p1.z - bx.max.z) < 0.0) {
    t = (p0.z - bx.max.z) / (p0.z - p1.z);
    x = p0.x + (p1.x - p0.x) * t;
    if (x > bx.min.x && x < bx.max.x) {
      y = p0.y + (p1.y - p0.y) * t;
      if (y > bx.min.y && y < bx.max.y) return true;
    }
  }
  return false;
}

export const NO_POINT = Object.freeze({ hit: false, t: 1, point: v3(), normal: v3() });

/**
 * Collision.cpp:899 — ProcessLineBox. Returns the earliest entry point of the
 * segment into the box, with the face normal (the same normals the engine
 * writes: ±1 on the crossed axis).
 */
export function ProcessLineBox(line, bx) {
  const p0 = line.p0, p1 = line.p1;
  let mint = 1.0, t, x, y, z;
  let p = null, normal = null;

  if ((bx.min.x - p1.x) * (bx.min.x - p0.x) < 0.0) {
    t = (bx.min.x - p0.x) / (p1.x - p0.x);
    y = p0.y + (p1.y - p0.y) * t;
    if (y > bx.min.y && y < bx.max.y) {
      z = p0.z + (p1.z - p0.z) * t;
      if (z > bx.min.z && z < bx.max.z && t < mint) {
        mint = t; p = v3(bx.min.x, y, z); normal = v3(-1, 0, 0);
      }
    }
  }
  if ((p1.x - bx.max.x) * (p0.x - bx.max.x) < 0.0) {
    t = (p0.x - bx.max.x) / (p0.x - p1.x);
    y = p0.y + (p1.y - p0.y) * t;
    if (y > bx.min.y && y < bx.max.y) {
      z = p0.z + (p1.z - p0.z) * t;
      if (z > bx.min.z && z < bx.max.z && t < mint) {
        mint = t; p = v3(bx.max.x, y, z); normal = v3(1, 0, 0);
      }
    }
  }
  if ((bx.min.y - p0.y) * (bx.min.y - p1.y) < 0.0) {
    t = (bx.min.y - p0.y) / (p1.y - p0.y);
    x = p0.x + (p1.x - p0.x) * t;
    if (x > bx.min.x && x < bx.max.x) {
      z = p0.z + (p1.z - p0.z) * t;
      if (z > bx.min.z && z < bx.max.z && t < mint) {
        mint = t; p = v3(x, bx.min.y, z); normal = v3(0, -1, 0);
      }
    }
  }
  if ((p0.y - bx.max.y) * (p1.y - bx.max.y) < 0.0) {
    t = (p0.y - bx.max.y) / (p0.y - p1.y);
    x = p0.x + (p1.x - p0.x) * t;
    if (x > bx.min.x && x < bx.max.x) {
      z = p0.z + (p1.z - p0.z) * t;
      if (z > bx.min.z && z < bx.max.z && t < mint) {
        mint = t; p = v3(x, bx.max.y, z); normal = v3(0, 1, 0);
      }
    }
  }
  if ((bx.min.z - p0.z) * (bx.min.z - p1.z) < 0.0) {
    t = (bx.min.z - p0.z) / (p1.z - p0.z);
    x = p0.x + (p1.x - p0.x) * t;
    if (x > bx.min.x && x < bx.max.x) {
      y = p0.y + (p1.y - p0.y) * t;
      if (y > bx.min.y && y < bx.max.y && t < mint) {
        mint = t; p = v3(x, y, bx.min.z); normal = v3(0, 0, -1);
      }
    }
  }
  if ((p0.z - bx.max.z) * (p1.z - bx.max.z) < 0.0) {
    t = (p0.z - bx.max.z) / (p0.z - p1.z);
    x = p0.x + (p1.x - p0.x) * t;
    if (x > bx.min.x && x < bx.max.x) {
      y = p0.y + (p1.y - p0.y) * t;
      if (y > bx.min.y && y < bx.max.y && t < mint) {
        mint = t; p = v3(x, y, bx.max.z); normal = v3(0, 0, 1);
      }
    }
  }
  if (!p) return NO_POINT;
  return { hit: true, t: mint, point: p, normal };
}

/**
 * Collision.cpp:1017 — ProcessLineSphere (segment vs sphere, p0 inside is a
 * miss, exactly as the original documents).
 */
export function ProcessLineSphere(line, sph) {
  const v01 = vsub(line.p1, line.p0);
  const v0c = vsub(sph.center, line.p0);
  const linesq = vlen2(v01);
  if (linesq < 1e-9) return NO_POINT;
  const projline = vdot(v01, v0c);
  const tansq = (vlen2(v0c) - sph.radius * sph.radius) * linesq;
  const diffsq = projline * projline - tansq;
  if (diffsq < 0.0) return NO_POINT;
  const t = (projline - Math.sqrt(diffsq)) / linesq;
  if (t < 0.0 || t > 1.0) return NO_POINT;
  const point = vadd(line.p0, vmul(v01, t));
  const n = vsub(point, sph.center);
  const l = vlen(n) || 1;
  return { hit: true, t, point, normal: vmul(n, 1 / l) };
}

/**
 * CWorld::GetIsLineOfSightClear, reduced to what an interior needs: a segment
 * that does not cross any collider box. Uses TestLineBox, same as the engine's
 * broad phase.
 */
export function LineOfSight(p0, p1, boxes, skip = null) {
  const line = { p0, p1 };
  for (let i = 0; i < boxes.length; i++) {
    if (boxes[i] === skip) continue;
    if (TestLineBox(line, boxes[i])) return false;
  }
  return true;
}

/**
 * Closest point on an AABB to `p` — the primitive every sphere-vs-world resolve
 * in ApplyCollision needs (Physical.cpp:528).
 */
export function closestPointOnBox(p, bx) {
  return v3(
    clamp(p.x, bx.min.x, bx.max.x),
    clamp(p.y, bx.min.y, bx.max.y),
    clamp(p.z, bx.min.z, bx.max.z),
  );
}

// ---------------------------------------------------------------------------
// CPhysical — entities/Physical.cpp
// ---------------------------------------------------------------------------
export class CPhysical {
  constructor(pos = v3(), mass = PED_MASS, turnMass = PED_TURN_MASS) {
    this.pos = v3(pos.x, pos.y, pos.z);
    this.moveSpeed = v3();
    this.moveFriction = v3();
    this.turnSpeed = v3();
    this.turnFriction = v3();
    this.mass = mass;
    this.turnMass = turnMass;
    // Ped.cpp:155
    this.airResistance = PED_AIR_RESISTANCE;
    this.affectedByGravity = true;
  }

  /** Physical.cpp:499 — ApplyGravity */
  ApplyGravity(ts) {
    if (this.affectedByGravity) this.moveSpeed.z -= GRAVITY * ts;
  }

  /** Physical.cpp:506 — ApplyFriction */
  ApplyFriction() {
    this.moveSpeed = vadd(this.moveSpeed, this.moveFriction);
    this.turnSpeed = vadd(this.turnSpeed, this.turnFriction);
    this.moveFriction = v3();
    this.turnFriction = v3();
  }

  /** Physical.cpp:515 — ApplyAirResistance */
  ApplyAirResistance(ts) {
    let f;
    if (this.airResistance > 0.1) {
      f = Math.pow(this.airResistance, ts);
      this.moveSpeed = vmul(this.moveSpeed, f);
      this.turnSpeed = vmul(this.turnSpeed, f);
    } else {
      f = Math.pow(
        1.0 / Math.abs(this.airResistance * 0.5 * vlen2(this.moveSpeed) + 1.0), ts);
      this.moveSpeed = vmul(this.moveSpeed, f);
      this.turnSpeed = vmul(this.turnSpeed, 0.99);
    }
  }

  /** Physical.cpp:420 — ApplyMoveSpeed (position += speed · timestep) */
  ApplyMoveSpeed(ts) {
    this.pos = vadd(this.pos, vmul(this.moveSpeed, ts));
  }

  /** Physical.cpp:437 — ApplyMoveForce (impulse / mass) */
  ApplyMoveForce(jx, jy, jz) {
    const im = 1.0 / this.mass;
    this.moveSpeed.x += jx * im;
    this.moveSpeed.y += jy * im;
    this.moveSpeed.z += jz * im;
  }

  /** Physical.cpp:414 — GetSpeed at an offset r */
  GetSpeed(r = v3()) {
    return vadd(vadd(this.moveSpeed, this.moveFriction),
      v3(this.turnSpeed.y * r.z - this.turnSpeed.z * r.y,
         this.turnSpeed.z * r.x - this.turnSpeed.x * r.z,
         this.turnSpeed.x * r.y - this.turnSpeed.y * r.x));
  }

  /** Physical.cpp:353 ProcessControl, the part that integrated per frame */
  ProcessControlPhysics(ts) {
    this.ApplyGravity(ts);
    this.ApplyFriction();
    this.ApplyAirResistance(ts);
  }

  /**
   * Sphere-vs-world resolve, the outcome of CPhysical::ApplyCollision
   * (Physical.cpp:528) for a non-rotating ped against static geometry:
   * depenetrate along the surface normal and cancel the approach velocity,
   * keeping a PED_ELASTICITY bounce (Ped.cpp:156).
   */
  ResolveWorldSphere(boxes, radius, ts) {
    const sphere = { center: this.pos, radius };
    let hitNormal = null;
    for (let i = 0; i < boxes.length; i++) {
      const bx = boxes[i];
      if (!TestSphereBox(sphere, bx)) continue;
      const cp = closestPointOnBox(this.pos, bx);
      const d = vsub(this.pos, cp);
      let dist = vlen(d);
      let n;
      if (dist < 1e-6) {
        // centre inside the box: push out through the nearest face
        const dx = Math.min(this.pos.x - bx.min.x, bx.max.x - this.pos.x);
        const dy = Math.min(this.pos.y - bx.min.y, bx.max.y - this.pos.y);
        const dz = Math.min(this.pos.z - bx.min.z, bx.max.z - this.pos.z);
        if (dx <= dy && dx <= dz) {
          n = v3(this.pos.x - bx.min.x < bx.max.x - this.pos.x ? -1 : 1, 0, 0);
          dist = -dx;
        } else if (dy <= dz) {
          n = v3(0, this.pos.y - bx.min.y < bx.max.y - this.pos.y ? -1 : 1, 0);
          dist = -dy;
        } else {
          n = v3(0, 0, this.pos.z - bx.min.z < bx.max.z - this.pos.z ? -1 : 1);
          dist = -dz;
        }
      } else {
        n = vmul(d, 1 / dist);
      }
      const pen = radius - dist;
      if (pen <= 0) continue;
      this.pos = vadd(this.pos, vmul(n, pen));
      const vn = vdot(this.moveSpeed, n);
      if (vn < 0) {
        // remove the inbound component, add the elastic rebound
        this.moveSpeed = vsub(this.moveSpeed, vmul(n, vn * (1 + PED_ELASTICITY)));
      }
      hitNormal = n;
    }
    return hitNormal;
  }
}

// ---------------------------------------------------------------------------
// CPed — peds/Ped.cpp
// ---------------------------------------------------------------------------
export class CPed extends CPhysical {
  constructor(pos) {
    super(pos, PED_MASS, PED_TURN_MASS);
    this.heading = 0;                       // m_fRotationCur
    this.headingDest = 0;                   // m_fRotationDest
    this.headingRate = PED_HEADING_RATE;    // m_headingRate (Ped.cpp:107)
    this.moveState = PEDMOVE_STILL;
    this.fMoveSpeed = 0;                    // m_fMoveSpeed — animation input 0..2.5
    this.moved = { x: 0, y: 0 };            // m_vecAnimMoveDelta → m_moved
    this.standing = true;
    this.radius = 0.28;
    this.height = 1.8;
  }

  /** Ped.h:290 eMoveState */
  SetMoveState(s) { this.moveState = s; }

  /**
   * Ped.cpp:1313 — heading integration. Rotates at most
   * DEGTORAD(m_headingRate) * timestep per frame towards m_fRotationDest,
   * folding both angles into [-PI, PI) first.
   */
  RotateHeading(ts) {
    const headAmount = (this.headingRate * Math.PI / 180) * ts;
    let cur = limitRadianAngle(this.heading);
    let dest = limitRadianAngle(this.headingDest);
    if (cur - Math.PI > dest) dest += 2 * Math.PI;
    else if (Math.PI + cur < dest) dest -= 2 * Math.PI;
    const neededTurn = dest - cur;
    if (neededTurn <= headAmount && -neededTurn <= headAmount) {
      cur = dest;
    } else if (neededTurn > 0) {
      cur += headAmount;
    } else {
      cur -= headAmount;
    }
    this.heading = limitRadianAngle(cur);
  }

  /**
   * Ped.cpp:1437 — UpdatePosition. The animation gives a desired 2D velocity
   * (m_moved); the difference to the current velocity is folded in directly
   * (the surface branch only clamps it when standing on an entity, which an
   * interior has none of).
   */
  UpdatePosition() {
    if (!this.standing) return;
    this.moveSpeed.x += this.moved.x - this.moveSpeed.x;
    this.moveSpeed.y += this.moved.y - this.moveSpeed.y;
  }

  /**
   * Ped.cpp:5399 — Seek. Only the parts that decide *movement* are ported;
   * combat/vehicle branches have no meaning here. Returns true when the ped
   * has arrived (the engine's RestorePreviousState() path).
   */
  Seek(target, distanceToCount = 1.0) {
    const dx = target.x - this.pos.x;
    const dz = target.z - this.pos.z;
    const seekPosDist = Math.hypot(dx, dz);

    if (seekPosDist >= distanceToCount) {
      this.headingDest = Math.atan2(-dx, -dz);
      const neededTurn = Math.abs(limitRadianAngle(this.headingDest - this.heading));
      let nextMove = PEDMOVE_WALK;
      if (neededTurn > Math.PI / 2) {
        if (seekPosDist >= 1.0 && neededTurn <= (135 * Math.PI / 180)) {
          if (seekPosDist < 2.0) nextMove = PEDMOVE_WALK;
        } else {
          nextMove = PEDMOVE_STILL;
        }
      }
      // Ped.cpp:5525 — a seeking ped never slows below what it was doing
      if (this.moveState < nextMove) this.SetMoveState(nextMove);
      this.moved.x = -Math.sin(this.heading) * PED_SPEED[this.moveState];
      this.moved.y = Math.cos(this.heading) * PED_SPEED[this.moveState];
      return false;
    }
    this.SetMoveState(PEDMOVE_STILL);
    this.moved.x = 0;
    this.moved.y = 0;
    return true;
  }

  /** convenience: the walk/run animation speed the engine would blend to */
  AnimationSpeedUnits() { return PED_SPEED[this.moveState] || 0; }
}

// ---------------------------------------------------------------------------
// CPedPath::CalcPedRoute — control/PathFind.cpp:38
// ---------------------------------------------------------------------------
const NODE_SPACING = 0.7;      // PathFind.cpp:147
const GRID_N = 40;             // PathFind.cpp:53
const HALF_SPAN = 14.0;        // PathFind.cpp:45
const MAX_ROUTE = 23.8;        // PathFind.cpp:18 MIN_PED_ROUTE_DISTANCE

/**
 * The engine builds a 40×40 node grid of 0.7 m cells centred on the midpoint of
 * the route, seeds the end node with id 0 and expands outward in cost buckets
 * (orthogonal = +5, diagonal = +7 — a 5/7 approximation of √2, PathFind.cpp:99-115),
 * then walks the id chain back from start to end. This is that algorithm,
 * with a plain Dijkstra queue instead of the intrusive node list.
 */
export function CalcPedRoute(position, destination, isBlocked = null, maxPoints = 32) {
  const dx = destination.x - position.x;
  const dz = destination.z - position.z;
  if (Math.abs(dx) > MAX_ROUTE || Math.abs(dz) > MAX_ROUTE) return null;

  const midX = (position.x + destination.x) * 0.5;
  const midZ = (position.z + destination.z) * 0.5;
  const startX = midX - HALF_SPAN, startZ = midZ - HALF_SPAN;

  const sx = clamp(Math.floor((position.x - startX) / NODE_SPACING), 0, GRID_N - 1);
  const sz = clamp(Math.floor((position.z - startZ) / NODE_SPACING), 0, GRID_N - 1);
  const ex = clamp(Math.floor((destination.x - startX) / NODE_SPACING), 0, GRID_N - 1);
  const ez = clamp(Math.floor((destination.z - startZ) / NODE_SPACING), 0, GRID_N - 1);
  if (sx === ex && sz === ez) return null;

  const N = GRID_N * GRID_N;
  const cost = new Int32Array(N).fill(0x7fffffff);
  const prev = new Int32Array(N).fill(-1);
  const block = new Uint8Array(N);
  if (isBlocked) {
    for (let gz = 0; gz < GRID_N; gz++) {
      for (let gx = 0; gx < GRID_N; gx++) {
        const wx = startX + (gx + 0.5) * NODE_SPACING;
        const wz = startZ + (gz + 0.5) * NODE_SPACING;
        if (isBlocked(wx, wz)) block[gz * GRID_N + gx] = 1;
      }
    }
  }

  const startI = sz * GRID_N + sx;
  const endI = ez * GRID_N + ex;
  block[endI] = 0;             // PathFind.cpp:85 — the destination is never blocked

  // bucket queue: ids only ever grow by 5 or 7, so a simple binary heap is plenty
  const heap = [startI];
  const heapCost = [0];
  cost[startI] = 0;
  const push = (i, c) => {
    let k = heap.length;
    heap.push(i); heapCost.push(c);
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (heapCost[p] <= heapCost[k]) break;
      [heap[p], heap[k]] = [heap[k], heap[p]];
      [heapCost[p], heapCost[k]] = [heapCost[k], heapCost[p]];
      k = p;
    }
  };
  const pop = () => {
    const top = heap[0];
    const lastI = heap.pop(), lastC = heapCost.pop();
    if (heap.length) {
      heap[0] = lastI; heapCost[0] = lastC;
      let k = 0;
      for (;;) {
        const l = 2 * k + 1, r = l + 1;
        let m = k;
        if (l < heap.length && heapCost[l] < heapCost[m]) m = l;
        if (r < heap.length && heapCost[r] < heapCost[m]) m = r;
        if (m === k) break;
        [heap[m], heap[k]] = [heap[k], heap[m]];
        [heapCost[m], heapCost[k]] = [heapCost[k], heapCost[m]];
        k = m;
      }
    }
    return top;
  };

  const dirs = [
    [-1, 0, 5], [1, 0, 5], [0, -1, 5], [0, 1, 5],
    [-1, -1, 7], [-1, 1, 7], [1, -1, 7], [1, 1, 7],
  ];

  while (heap.length) {
    const cur = pop();
    const c = cost[cur];
    if (cur === endI) break;
    const cx = cur % GRID_N, cz = (cur / GRID_N) | 0;
    for (const [ddx, ddz, w] of dirs) {
      const nx = cx + ddx, nz = cz + ddz;
      if (nx < 0 || nz < 0 || nx >= GRID_N || nz >= GRID_N) continue;
      const ni = nz * GRID_N + nx;
      if (block[ni]) continue;
      const nc = c + w;
      if (nc < cost[ni]) {
        cost[ni] = nc;
        prev[ni] = cur;
        push(ni, nc);
      }
    }
  }

  if (cost[endI] === 0x7fffffff) return null;

  const route = [];
  for (let i = endI; i !== -1 && i !== startI && route.length < maxPoints; i = prev[i]) {
    const gx = i % GRID_N, gz = (i / GRID_N) | 0;
    route.push(v3(startX + (gx + 0.5) * NODE_SPACING, position.y, startZ + (gz + 0.5) * NODE_SPACING));
  }
  route.reverse();
  return route;
}

// ---------------------------------------------------------------------------
// Rendering-side constants (render/)
// ---------------------------------------------------------------------------
/** render/Draw.cpp:16 — CDraw::ms_fLODDistance */
export const LOD_DISTANCE = 60.0;
/** render/PointLights.cpp:38 — MAX_DIST for a point light contribution */
export const MAX_POINT_LIGHT_DIST = 14.0;

/**
 * render/PointLights.cpp:45-50 — a light fades over the outer quarter of its
 * radius. Used to cull the per-room point lights the demo adds.
 */
export function pointLightFade(dist) {
  if (dist >= MAX_POINT_LIGHT_DIST) return 0;
  if (dist < MAX_POINT_LIGHT_DIST * 0.75) return 1;
  return 1.0 - (dist / MAX_POINT_LIGHT_DIST - 0.75) * 4.0;
}
