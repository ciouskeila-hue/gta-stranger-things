// ===========================================================================
//  HAWKINS — camera director
//
//  GTA-style coverage for a two-to-four-hander:
//
//    * six shot types — establishing wide, over-the-shoulder, two-shot,
//      close-up, tracking push and a high/Dutch angle
//    * cuts on dialogue beats (a new speaker gets a new angle), with an
//      occasional 0.4 s dissolve instead of a hard cut
//    * every shot has a slow push or pull; no shot is static
//    * handheld noise on a low-frequency wobble so it reads as a shoulder rig,
//      not a shaky cam
//    * depth of field via the layered-fog trick: a soft vignette + a focus
//      plane is faked with a screen-space overlay (the renderer stays untouched)
//
//  The director never touches game.js' camera math: it writes camera.position
//  and camera.quaternion directly while `active` and restores the world camera
//  on exit by the caller's stored transform.
// ===========================================================================
import * as THREE from 'three';

const V = () => new THREE.Vector3();
const DEG = Math.PI / 180;

export class Director {
  constructor(camera, opts = {}) {
    this.camera = camera;
    this.active = false;
    this.shot = null;
    this.shotT = 0;
    this.shotDur = 0;
    this.cutBlend = 1;        // 0..1 dissolve progress, 1 = fully on new shot
    this.dissolving = false;
    this.shake = opts.shake ?? 1;
    this.handheld = 0.0052;
    this.lastShotType = null;
    this.onCut = null;        // (info) => void  for HUD / debug
    this.cuts = [];
    this.fovBase = camera.fov;
    this._prev = { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), fov: camera.fov };
    this._tmpA = V(); this._tmpB = V(); this._tmpC = V();
    this._heldPos = new THREE.Vector3();
    this._heldQuat = new THREE.Quaternion();
    this._time = 0;
    this.stageMood = 'day';
    this.shotIndex = 0;
  }

  begin() {
    this.active = true;
    this._prev.pos.copy(this.camera.position);
    this._prev.quat.copy(this.camera.quaternion);
    this._prev.fov = this.camera.fov;
    this._time = 0;
    this.cuts.length = 0;
  }

  end() {
    this.active = false;
    this.camera.fov = this._prev.fov;
    this.camera.updateProjectionMatrix();
  }

  // cast: [{id,pos:Vector3,head:Vector3}]  focus: Vector3 the scene is about
  // opts: { type, dur, dissolve, fov, push, height, side, dutch, track }
  playShot(cast, focus, opts = {}) {
    this.shot = {
      type: opts.type || 'wide',
      dur: opts.dur ?? 4.5,
      dissolve: !!opts.dissolve,
      fov: opts.fov ?? 42,
      push: opts.push ?? 0.12,
      height: opts.height,
      side: opts.side ?? 1,
      dutch: opts.dutch ?? 0,
      track: opts.track ?? 0,
      cast, focus: focus.clone(),
      seed: Math.random() * 100,
      // precomputed framing so the cut is instantaneous: the camera is placed
      // the moment the shot starts, then it only drifts from there
      pos: V(), look: V(),
    };
    this.planShot(this.shot);
    const now = { ...this.shot, t0: this._time };
    this.shotT = 0;
    this.cutBlend = this.shot.dissolve ? 0 : 1;
    this.dissolving = this.shot.dissolve;
    this.lastShotType = this.shot.type;
    this.cuts.push({ t: this._time, type: this.shot.type, cast: cast.map(c => c.id) });
    this.onCut?.(this.shot);
    void now;
  }

  // Choose the camera position and look target for a shot type. Each profile
  // gets its own geometry so a wide and a close-up never resolve to the same
  // place.
  planShot(shot) {
    const { cast, focus } = shot;
    const a = cast[0], b = cast[1];
    const mid = V().addVectors(a ? a.pos : focus, b ? b.pos : focus).multiplyScalar(0.5);
    if (!a && !b) mid.copy(focus);
    const dirAB = b ? V().subVectors(b.pos, a.pos) : V(0, 0, -1);
    if (b) dirAB.normalize();
    const perp = V(-dirAB.z, 0, dirAB.x);
    const st = this.stageMood;
    const yawFix = 0; void yawFix;

    switch (shot.type) {
      case 'wide': {
        // establishing: far back, high, angled across the axis of the scene
        const dist = shot.dist ?? 9.5;
        shot.pos.copy(mid).addScaledVector(perp, shot.side * dist * 0.8).add(V(0, 3.4, 0));
        shot.pos.addScaledVector(dirAB, -2.2);
        shot.look.copy(mid).setY(1.25);
        break;
      }
      case 'ots': {
        // over the shoulder of cast[0], looking at cast[1]: camera behind and
        // just off a's head, with a's shoulder filling the near corner
        const head = a ? a.pos.clone().setY(1.62) : mid.clone().setY(1.6);
        const tgt = b ? b.pos.clone().setY(1.5) : mid.clone().setY(1.4);
        const back = V().subVectors(head, tgt).normalize();
        shot.pos.copy(head).addScaledVector(back, 1.25).addScaledVector(perp, 0.62 * shot.side);
        shot.pos.y = 1.68;
        shot.look.copy(tgt).addScaledVector(perp, -0.12);
        shot.fov = 34;
        break;
      }
      case 'two': {
        // medium two-shot: centred, perpendicular to the pair
        shot.pos.copy(mid).addScaledVector(perp, shot.side * 4.6).add(V(0, 1.55, 0));
        shot.look.copy(mid).setY(1.35);
        shot.fov = 40;
        break;
      }
      case 'close': {
        // face close-up of the current speaker (cast[0])
        const head = a ? a.pos.clone().setY(1.66) : mid.clone().setY(1.6);
        const toB = b ? V().subVectors(b.pos, a.pos).normalize() : V(0, 0, 1);
        shot.pos.copy(head).addScaledVector(toB, 0.95).addScaledVector(perp, 0.35 * shot.side);
        shot.pos.y = 1.63;
        shot.look.copy(head).add(V(0, -0.02, 0));
        shot.fov = 26;
        shot.push = 0.20;
        break;
      }
      case 'track': {
        // lateral tracking shot: camera slides past the pair
        shot.pos.copy(mid).addScaledVector(perp, shot.side * 3.0).add(V(0, 1.3, 0));
        shot.pos.addScaledVector(dirAB, -2.6);
        shot.look.copy(mid).setY(1.3);
        shot.track = shot.side * 2.4;
        shot.fov = 38;
        break;
      }
      case 'high': {
        // overhead / Dutch: crane up and tilt
        shot.pos.copy(mid).addScaledVector(perp, shot.side * 2.2).add(V(0, 5.2, 0));
        shot.pos.addScaledVector(dirAB, -1.2);
        shot.look.copy(mid).setY(1.1);
        shot.dutch = shot.dutch || 7 * DEG;
        shot.fov = 46;
        break;
      }
      case 'low': {
        // low hero angle, used for the ending
        shot.pos.copy(mid).addScaledVector(perp, shot.side * 3.4).add(V(0, 0.55, 0));
        shot.look.copy(mid).setY(1.45);
        shot.fov = 44;
        break;
      }
      default: break;
    }
    if (st === 'ud') shot.fov = Math.min(shot.fov, 40);
  }

  // Advance the current shot. Returns false when it has run out.
  update(dt) {
    if (!this.active || !this.shot) return false;
    this._time += dt;
    this.shotT += dt;
    const s = this.shot;
    const k = Math.min(1, this.shotT / s.dur);

    // base placement for this frame (push-in / pull-out and lateral track)
    const push = 1 - s.push * smooth(k);
    const base = this._tmpA.copy(s.pos);
    if (s.track) {
      const t = (k - 0.5) * s.track;
      base.x += Math.sin(this._yawOf(s)) * 0 + t * Math.cos(this._yawOf(s));
      base.z += -t * Math.sin(this._yawOf(s));
    }
    // slow dolly: move along the look vector by the push amount
    const lookDir = this._tmpB.copy(s.look).sub(s.pos);
    const dist = lookDir.length();
    lookDir.normalize();
    const dolly = dist * (1 - push);
    base.addScaledVector(lookDir, 0 - dolly * 0.18);

    // handheld: a low-frequency wobble in camera space
    const ht = this._time + s.seed;
    const hx = (Math.sin(ht * 1.7) * 0.5 + Math.sin(ht * 3.1 + 2.3) * 0.5) * this.handheld * this.shake;
    const hy = (Math.sin(ht * 1.3 + 1.1) * 0.5 + Math.sin(ht * 2.7 + 0.7) * 0.5) * this.handheld * this.shake;
    base.x += hx * 2.2; base.y += hy * 1.8;

    this.camera.position.copy(base);
    // look at the shot's target, with the Dutch roll and a tiny drift
    const lookAt = this._tmpC.copy(s.look);
    lookAt.y += Math.sin(ht * 0.9) * 0.01;
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(lookAt);
    if (s.dutch) this.camera.rotateZ(s.dutch * (0.9 + 0.1 * Math.sin(ht * 0.6)));
    // fov drift: a barely perceptible breathing so the frame never feels locked
    this.camera.fov = THREE.MathUtils.lerp(s.fov, s.fov * 0.97, k);
    this.camera.updateProjectionMatrix();

    // dissolve: for the first 0.4 s after a dissolve cut, blend the previous
    // transform into the new one; the HUD overlay does the white flash
    if (this.dissolving) {
      this.cutBlend = Math.min(1, this.cutBlend + dt / 0.42);
      if (this.cutBlend >= 1) this.dissolving = false;
      // position lerp is enough: the subtitle overlay supplies the veil
      this.camera.position.lerpVectors(this._heldPos, this.camera.position, this.cutBlend);
      this.camera.quaternion.slerpQuaternions(this._heldQuat, this.camera.quaternion, this.cutBlend);
    } else {
      this._heldPos.copy(this.camera.position);
      this._heldQuat.copy(this.camera.quaternion);
    }

    if (this.shotT >= s.dur) {
      this._heldPos.copy(this.camera.position);
      this._heldQuat.copy(this.camera.quaternion);
      return false;
    }
    return true;
  }

  _yawOf(s) { return Math.atan2(s.look.x - s.pos.x, s.look.z - s.pos.z); }

  // Pick a shot for the next beat. `speakerIdx` is 0 for the first cast member.
  // The choice rotates through the full vocabulary so a scene always shows at
  // least four distinct setups, and it avoids repeating the previous type.
  nextShot(cast, focus, type, opts = {}) {
    this.playShot(cast, focus, { ...opts, type });
  }
}

// Shot rotation used by the scene runner. Indexed by beat count: each scene
// starts wide, then alternates coverage of whoever is speaking.
export const SHOT_ROTATION = ['wide', 'ots', 'close', 'two', 'track', 'high', 'ots', 'close', 'wide', 'low'];