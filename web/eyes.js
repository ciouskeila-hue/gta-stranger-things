// ===========================================================================
//  EYES — gaze and blinking for the modelled eyeballs
//
//  The scans ship with the eyes painted into the face texture: a flat decal on
//  a nearly flat patch of skin, with no ball, no lid and no shape key to drive.
//  A painted eye cannot move, so it always looks at nothing — the single
//  strongest "this is a photo of a face, not a person" cue at conversation
//  distance.
//
//  eleven.glb now carries real geometry: a sclera ball, an iris and pupil disc,
//  and a clear corneal dome, one set per eye, skinned to its own eye_A / eye_B
//  bone. In front of each ball sits a thin lid shell whose almond opening is the
//  palpebral fissure; it is skinned to its own lid_A / lid_B bone.
//
//  The blink collapses that lid shell along its vertical axis, which draws the
//  aperture shut over a ball that stays spherical — what a real lid does. An
//  earlier version had no lid geometry and squashed the ball itself, which worked
//  only while the ball was the outermost surface; once a lid shell sits in front
//  of it, flattening the ball just makes it bulge through an opening that never
//  changes size. The no-lid path is kept for models built before the shells
//  existed.
// ===========================================================================

import * as THREE from './vendor/three.module.min.js';

const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _v = new THREE.Vector3();

// Rest state per eye bone, captured once so gaze and blink compose instead of
// overwriting each other.
function captureRest(bone) {
  if (bone.userData.eyeRest) return bone.userData.eyeRest;
  const rest = {
    quat: bone.quaternion.clone(),
    scale: bone.scale.clone(),
    position: bone.position.clone(),
  };
  bone.userData.eyeRest = rest;
  return rest;
}

// ---------------------------------------------------------------------------
//  Blink timing
//
//  A real blink is ~100-150 ms down and ~150-200 ms up, with a short hold. Two
//  independent timers (next blink, current phase) rather than a sine, because a
//  sine blink is visibly periodic and reads as a mechanical tic.
// ---------------------------------------------------------------------------
function newBlinkState(seed) {
  return {
    t: -1,                 // -1 = idle
    next: 1.5 + (seed % 3.1),
    dur: 0.16,
    hold: 0.04,
    double: false,         // people often blink twice in a row
    seed,
  };
}

function blinkAmount(bs, dt) {
  if (bs.t < 0) {
    bs.next -= dt;
    if (bs.next <= 0) {
      bs.t = 0;
      bs.dur = 0.13 + Math.random() * 0.05;
      bs.hold = 0.02 + Math.random() * 0.03;
      bs.double = Math.random() < 0.22;
    }
    return 0;
  }
  bs.t += dt;
  const down = bs.dur;
  const up = bs.dur * 1.35;
  let a;
  if (bs.t < down) {
    a = bs.t / down;
  } else if (bs.t < down + bs.hold) {
    a = 1;
  } else if (bs.t < down + bs.hold + up) {
    a = 1 - (bs.t - down - bs.hold) / up;
  } else {
    bs.t = -1;
    // schedule the next one: 2-7 s, or a fast second blink after a double
    bs.next = bs.double ? 0.12 + Math.random() * 0.10
                        : 2.0 + Math.random() * 5.0;
    return 0;
  }
  // ease so the lid accelerates into the close and eases out of the open
  return a * a * (3 - 2 * a);
}

// ---------------------------------------------------------------------------
//  Gaze
//
//  Eyes do not stare fixedly: they make small saccades every few hundred ms and
//  drift slowly in between. Driving the bone straight at a target gives the
//  glassy unblinking stare that makes a rig look dead, so the target itself is
//  moved by a saccade model and the bone eases toward it.
// ---------------------------------------------------------------------------
function newGazeState(seed) {
  return {
    yaw: 0, pitch: 0,            // current, radians
    tYaw: 0, tPitch: 0,          // target
    next: Math.random() * 0.6,
    seed,
  };
}

// `look` is an optional world-space point to look at; without one the eyes
// wander around the neutral direction.
function updateGaze(g, dt, look, bone, head) {
  g.next -= dt;
  if (g.next <= 0) {
    if (look && head) {
      // aim at the point, expressed in the head's own frame so the eyes keep
      // tracking when the head turns
      head.updateWorldMatrix(true, false);
      const inv = head.matrixWorld.clone().invert();
      _v.copy(look).applyMatrix4(inv);
      // the eye's forward is head-local +Y (the bone was built pointing at the
      // socket normal); yaw is about local Z-ish and pitch about local X
      const yaw = Math.atan2(_v.x, _v.y);
      const pitch = Math.atan2(-_v.z, Math.hypot(_v.x, _v.y));
      // clamp to a plausible oculomotor range: eyes cannot roll past ~35 deg
      g.tYaw = THREE.MathUtils.clamp(yaw, -0.55, 0.55);
      g.tPitch = THREE.MathUtils.clamp(pitch, -0.40, 0.40);
    } else {
      g.tYaw = (Math.random() - 0.5) * 0.16;
      g.tPitch = (Math.random() - 0.5) * 0.10;
    }
    // saccades are fast: 2-4 per second when scanning, slower when idle
    g.next = look ? 0.25 + Math.random() * 0.45 : 0.7 + Math.random() * 1.6;
  }
  // A saccade completes in ~40 ms; exponential smoothing at this rate is close
  // enough and cannot overshoot.
  const k = Math.min(1, dt * 26);
  g.yaw += (g.tYaw - g.yaw) * k;
  g.pitch += (g.tPitch - g.pitch) * k;

  const rest = captureRest(bone);
  // Bone local: Y is the gaze axis, so pitch is about X and yaw about Z.
  _e.set(g.pitch, 0, g.yaw, 'YXZ');
  _q.setFromEuler(_e);
  bone.quaternion.copy(rest.quat).multiply(_q);
}

// ---------------------------------------------------------------------------
//  Public
// ---------------------------------------------------------------------------

// Find the eye bones on a loaded character. Returns null when the model has no
// modelled eyes (the crowd scans), so callers can just skip.
export function attachEyes(root) {
  if (!root) return null;
  let arm = null;
  root.traverse(o => { if (o.isBone && !arm) arm = o; });
  // walk up to the skeleton root, then look the bones up by name
  let skeleton = null;
  root.traverse(o => { if (o.isSkinnedMesh && o.skeleton && !skeleton) skeleton = o.skeleton; });
  if (!skeleton) return null;

  const find = (n) => skeleton.bones.find(b => b.name === n) || null;
  const a = find('eye_A'), b = find('eye_B');
  if (!a || !b) return null;

  const head = skeleton.bones.find(x => /head/i.test(x.name)) || null;
  captureRest(a); captureRest(b);

  // Older builds of eleven.glb have no lid bones, and the lid geometry was bound
  // to the eye bones. Blinking then has to fall back to squashing the ball.
  const lids = [find('lid_A'), find('lid_B')];
  const hasLids = lids[0] && lids[1];
  if (hasLids) { captureRest(lids[0]); captureRest(lids[1]); }

  // The shutter is the skin that actually closes the eye. It is parked above the
  // aperture at rest and slid down over it by the blink.
  const shutters = [find('shutter_A'), find('shutter_B')];
  const hasShutters = shutters[0] && shutters[1];
  if (hasShutters) { captureRest(shutters[0]); captureRest(shutters[1]); }

  return {
    root, head, bones: [a, b], lids: hasLids ? lids : null,
    shutters: hasShutters ? shutters : null,
    gaze: [newGazeState(1.7), newGazeState(4.3)],
    blink: [newBlinkState(2.1), newBlinkState(5.9)],
    // pupil response is driven by light, which this game does not model, so the
    // pupils stay put; the field exists so a future lighting hook can use it
    look: null,
  };
}

// Point both eyes at a world-space target. Pass null to let them wander.
export function lookAt(eyes, point) {
  if (eyes) eyes.look = point || null;
}

const _s = new THREE.Vector3();
// How far the ball retracts along its gaze axis when the lid is fully shut.
// Enough to clear the closed lid shell, which is thin and sits just proud of the
// ball; more than the shell's own thickness and the ball disappears into the
// socket, which reads as an empty eye.
const LID_RETRACT = 0.034;
const _fwd = new THREE.Vector3();

export function updateEyes(eyes, dt) {
  if (!eyes) return;
  // clamp dt: a tab that was backgrounded for ten seconds must not produce a
  // ten-second blink or a gaze that snaps
  dt = Math.min(dt, 0.05);

  for (let i = 0; i < 2; i++) {
    const bone = eyes.bones[i];
    if (!bone) continue;
    const rest = captureRest(bone);

    // ---- gaze ----
    updateGaze(eyes.gaze[i], dt, eyes.look, bone, eyes.head);

    // ---- blink ----
    const bl = blinkAmount(eyes.blink[i], dt);
    const open = 1 - bl;
    // A blink needs skin to pass in front of the opening. The lid shell is a band
    // with an almond *hole*, so scaling or squashing it cannot fill that hole -
    // every attempt along those lines left iris or sclera on show, which reads as
    // a stare or a rolled-back eye rather than a blink. So the model carries a
    // separate shutter disc: skin of the same colour and curvature, parked above
    // the aperture at rest and slid down across it. The lid shell also squeezes a
    // little so the closed eye narrows instead of staying a wide almond.
    const shutter = eyes.shutters && eyes.shutters[i];
    if (shutter) {
      const srest = captureRest(shutter);
      // The disc sits centred on the aperture and is scaled to nothing at rest, so
      // a blink just scales it up. No travel reference is needed, which matters
      // because the park offset this replaces lived in the mesh transform and was
      // applied away on export.
      const k = bl * bl * (3 - 2 * bl);          // smoothstep, so the lid eases
      shutter.scale.set(srest.scale.x * k, srest.scale.y * k, srest.scale.z * k);
      bone.scale.copy(rest.scale);
      const lidBone = eyes.lids && eyes.lids[i];
      if (lidBone) {
        const lrest = captureRest(lidBone);
        lidBone.scale.set(lrest.scale.x * (1 + bl * 0.03), lrest.scale.y * (1 - bl * 0.55),
                          lrest.scale.z);
      }
    } else if (eyes.lids && eyes.lids[i]) {
      const lidBone = eyes.lids[i];
      const lrest = captureRest(lidBone);
      const ly = Math.max(0.04, open);
      lidBone.scale.set(lrest.scale.x, lrest.scale.y * ly, lrest.scale.z);
      bone.scale.copy(rest.scale);
      _fwd.set(0, 1, 0).applyQuaternion(bone.quaternion).multiplyScalar(-bl * LID_RETRACT);
      bone.position.copy(rest.position).add(_fwd);
    } else {
      // Do not let it reach zero: at 0 the ball vanishes and the socket shows a
      // hole. 0.06 keeps a sliver of sclera so the closed lid line still reads.
      const sy = Math.max(0.06, open);
      // squash slightly wider as it closes, which is what a lid does to the ball
      const sxz = 1 + bl * 0.10;
      bone.scale.set(rest.scale.x * sxz, rest.scale.y * sy, rest.scale.z * sxz);
    }
  }
}
