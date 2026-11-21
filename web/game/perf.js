// ===========================================================================
//  HAWKINS — performance layer
//
//  No audio yet: a line of dialogue is played entirely by body language. This
//  module owns that performance.
//
//    * mouth      — jaw / lip driver from a pseudo-syllable track generated off
//                   the line text (so it stays in sync with the subtitle's own
//                   duration and does not need a recorded take)
//    * gesture    — a vocabulary (stand / explain / point / shrug / surprised /
//                   radio / phone / nod) blended as additive deltas over the
//                   idle pose the world's poseRig already produces
//    * listening  — the partner reacts: nods, tilts, steps back on a shout,
//                   folds arms when the talk turns serious
//    * emotes     — brow/lid tension, posture; all blended with a weight so
//                   two clips can cross-fade in 120 ms
//
//  It is deliberately additive to game.js' poseRig output: poseRig writes the
//  base standing/walking pose, then this layer adds rotations. A scan rig's
//  rest rotation is never overwritten, so the A-pose correction survives.
// ===========================================================================

const smooth = t => t * t * (3 - 2 * t);
const clamp01 = v => v < 0 ? 0 : v > 1 ? 1 : v;
const rand = (a, b) => a + Math.random() * (b - a);

// ---------------------------------------------------------------------------
//  A syllable track from text. Each Chinese character is one beat (a syllable),
//  punctuation stretches the beat. This drives both mouth openness and the
//  line's natural duration, which keeps subtitle and jaw in lockstep.
// ---------------------------------------------------------------------------
export function buildSpeechTrack(text, secondsPerBeat = 0.152) {
  const chars = [...text].filter(c => !/\s/.test(c));
  const beats = [];
  let t = 0;
  for (const c of chars) {
    let dur = secondsPerBeat;
    if ('，、；：,;:'.includes(c)) dur = 0.30;
    else if ('。！？.!?…—'.includes(c)) dur = 0.38;
    else if ('「」『』（）()"\'“”'.includes(c)) dur = 0.10;
    const spoken = !'，、；：,;:。！？.!?…—「」『』（）()"\'“”'.includes(c);
    beats.push({ ch: c, t0: t, t1: t + dur, spoken });
    t += dur;
  }
  return { beats, duration: Math.max(1.4, t + 0.45) };
}

// Mouth openness at time t: base 0.06, per-syllable arch, with occasional
// closed lips between words so it does not read as a fish.
function mouthAt(track, t, seed) {
  if (!track) return 0;
  const { beats } = track;
  // find the beat under t with a cheap scan (tracks are short)
  let b = null;
  for (let i = 0; i < beats.length; i++) {
    if (t >= beats[i].t0 && t < beats[i].t1) { b = beats[i]; break; }
  }
  if (!b) return 0.02;
  if (!b.spoken) return 0.02;
  const k = (t - b.t0) / Math.max(1e-4, b.t1 - b.t0);
  const arch = Math.sin(Math.PI * clamp01(k));
  // a per-character vowel height so "啊" opens wider than "嗯"
  const h = 0.45 + 0.55 * ((Math.sin(seed + b.t0 * 13.7) * 0.5 + 0.5));
  return 0.08 + arch * 0.92 * h;
}

// ---------------------------------------------------------------------------
//  Gesture clips. Each returns additive euler deltas for named bones.
//  Values are in radians; signs follow the rig: +x pitches arms forward
//  (bone-local for our rigs, delta-from-rest for scans).
// ---------------------------------------------------------------------------
const GESTURES = {
  stand: {
    dur: 3.2, loop: true,
    apply(o, t, k) {
      // breathing sway, weight shift, hands loosely at the sides
      o.chest.x += Math.sin(t * 1.1) * 0.012 * k;
      o.spine.y += Math.sin(t * 0.47) * 0.030 * k;
      o.head.y += Math.sin(t * 0.31 + 1.3) * 0.06 * k;
      o.head.x += Math.sin(t * 0.8) * 0.02 * k;
      o.armL.x += Math.sin(t * 0.9) * 0.03 * k;
      o.armR.x += Math.sin(t * 0.9 + 2.1) * 0.03 * k;
    },
  },
  explain: {
    dur: 2.4, loop: true,
    apply(o, t, k) {
      const s = Math.sin(t * 3.1);
      o.armR.x += (-0.55 + s * 0.22) * k;
      o.forearmR.x += (-0.75 + s * 0.18) * k;
      o.armR.z += (0.16 + s * 0.05) * k;
      o.armL.x += (-0.18 + Math.sin(t * 2.3 + 1.1) * 0.1) * k;
      o.forearmL.x += -0.42 * k;
      o.chest.y += s * 0.05 * k;
      o.head.y += Math.sin(t * 1.7) * 0.08 * k;
    },
  },
  point: {
    dur: 2.8, loop: true,
    apply(o, t, k) {
      // one arm out toward the partner, held, with a small jab on the beat
      const jab = Math.max(0, Math.sin(t * 1.9)) ** 6;
      o.armR.x += (-1.02 - jab * 0.12) * k;
      o.armR.z += 0.10 * k;
      o.forearmR.x += (-0.18 - jab * 0.10) * k;
      o.chest.y += -0.10 * k;
      o.head.y += 0.05 * k;
    },
  },
  shrug: {
    dur: 2.0, loop: true,
    apply(o, t, k) {
      const s = Math.sin(t * 1.6);
      o.armL.z += (0.55 + s * 0.08) * k;
      o.armR.z += (-0.55 - s * 0.08) * k;
      o.armL.x += -0.28 * k;
      o.armR.x += -0.28 * k;
      o.forearmL.x += -0.9 * k;
      o.forearmR.x += -0.9 * k;
      o.head.y += s * 0.1 * k;
      o.chest.x += 0.04 * k;
    },
  },
  surprised: {
    dur: 1.6, loop: true,
    apply(o, t, k) {
      const hit = Math.exp(-((t % 1.6) * 2.0));
      o.spine.x += (-0.16 - hit * 0.10) * k;
      o.head.x += (-0.12 - hit * 0.1) * k;
      o.armL.z += (0.62 + hit * 0.35) * k;
      o.armR.z += (-0.62 - hit * 0.35) * k;
      o.armL.x += -0.5 * k;
      o.armR.x += -0.5 * k;
      o.forearmL.x += -0.7 * k;
      o.forearmR.x += -0.7 * k;
    },
  },
  radio: {
    dur: 2.2, loop: true,
    apply(o, t, k) {
      // both hands up near the chest, thumbing a handset
      const s = Math.sin(t * 5.2);
      o.armR.x += (-1.45 + s * 0.04) * k;
      o.forearmR.x += -1.35 * k;
      o.armR.z += 0.35 * k;
      o.head.x += 0.05 * k;
    },
  },
  phone: {
    dur: 2.2, loop: true,
    apply(o, t, k) {
      const s = Math.sin(t * 1.3);
      o.armR.x += (-1.5 + s * 0.03) * k;
      o.forearmR.x += -1.5 * k;
      o.armR.z += 0.28 * k;
      o.head.x += (0.06 + s * 0.02) * k;
      o.head.z += 0.04 * k;
    },
  },
  nod: {
    dur: 1.2, loop: true,
    apply(o, t, k) {
      const n = Math.sin(t * 4.0);
      o.head.x += n * 0.13 * k;
      o.neck.x += n * 0.05 * k;
    },
  },
  listen: {
    dur: 4.0, loop: true,
    apply(o, t, k) {
      // listener reaction: slow head tilt, occasional nod, arms crossed
      const tilt = Math.sin(t * 0.55) * 0.12;
      const nod = Math.max(0, Math.sin(t * 1.15)) ** 4;
      o.head.z += tilt * k;
      o.head.x += (0.03 + nod * 0.09) * k;
      o.armL.x += -0.45 * k;
      o.armR.x += -0.45 * k;
      o.armL.z += 0.30 * k;
      o.armR.z += -0.30 * k;
      o.forearmL.x += -1.3 * k;
      o.forearmR.x += -1.3 * k;
      o.chest.x += 0.02 * k;
    },
  },
};

// Emotes bias the performance on top of the gesture: brow tension, posture,
// and how fast the character moves.
const EMOTES = {
  serious: { brow: 0.5, lean: 0.05, mouthMin: 0.18 },
  worried: { brow: 0.8, lean: 0.10, headTilt: 0.06 },
  scared: { brow: 1, lean: 0.16, shiver: 0.5, headTilt: 0.10 },
  sad: { brow: 0.4, lean: 0.20, headTilt: 0.18, lookDown: 0.15 },
  tired: { brow: 0.2, lean: 0.10, headTilt: 0.05, lookDown: 0.08 },
  surprised: { brow: 1, lean: -0.12, headTilt: 0.0 },
};

// ---------------------------------------------------------------------------
//  Performer: one actor's performance state machine.
// ---------------------------------------------------------------------------
export class Performer {
  constructor(actor, rigAdapter, opts = {}) {
    this.actor = actor;          // { root, bones, ... } from the world
    this.rig = rigAdapter;
    this.name = opts.name || '';
    this.mode = 'listen';        // listen | speak | idle
    this.gesture = 'stand';
    this.prevGesture = 'stand';
    this.gestureW = 1;
    this.gestureBlend = 0;       // 0..1 finishing previous clip
    this.emote = 'serious';
    this.speech = null;
    this.lineT = 0;
    this.lineDur = 0;
    this.t = Math.random() * 10;
    this.speaking = false;
    this.listening = false;
    this.lookAt = null;          // THREE.Vector3 world point to turn toward
    this.seed = Math.random() * 100;
    this.blinkT = rand(0.5, 3.0);
    this.blinkK = 0;
    this.energy = 1;
    this.offsets = {};
    this._acc = {};
    this.posture = 0;
    this.reactionT = 0;
    this.reaction = 0;           // 0..1 nod / startle impulse
    this.radioLine = !!opts.radio;
  }

  startLine(line, track) {
    this.speaking = true;
    this.mode = 'speak';
    this.lineT = 0;
    this.lineDur = track.duration;
    this.speech = track;
    this.prevGesture = this.gesture;
    this.gesture = line.gesture || 'explain';
    this.emote = line.emote || 'serious';
    this.reaction = 1;
    this.reactionT = 0;
  }

  stopLine() {
    this.speaking = false;
    this.mode = 'listen';
    this.prevGesture = this.gesture;
    this.gesture = 'listen';
    this.emote = 'serious';
  }

  idleListen() {
    this.speaking = false;
    this.mode = 'listen';
    this.gesture = 'listen';
    this.emote = 'serious';
  }

  // Impulse used by the listener when the speaker shouts or a beat lands.
  react(kind = 'nod') {
    this.reaction = 1;
    this.reactionKind = kind;
    this.reactionT = 0;
  }

  update(dt) {
    this.t += dt;
    if (this.speaking) this.lineT += dt;
    else this.lineT = 0;
    if (this.reaction > 0) {
      this.reactionT += dt;
      this.reaction = Math.max(0, 1 - this.reactionT / (this.reactionKind === 'startle' ? 0.6 : 0.9));
    }
    this.blinkT -= dt;
    if (this.blinkT <= 0) { this.blinkK = 1; this.blinkT = rand(2.2, 5.5); }
    if (this.blinkK > 0) this.blinkK = Math.max(0, this.blinkK - dt * 9);
  }

  // Write the performance into the bone set. Called after the world's poseRig.
  apply() {
    const B = this.actor.bones;
    if (!B) return;
    const R = (name) => B[name];
    // start every delta at zero; the gesture clips add into it
    const o = this._acc;
    for (const k of ['head', 'neck', 'chest', 'spine', 'hips', 'armL', 'armR', 'forearmL', 'forearmR']) {
      if (!o[k]) o[k] = { x: 0, y: 0, z: 0 }; else { o[k].x = 0; o[k].y = 0; o[k].z = 0; }
    }

    const em = EMOTES[this.emote] || EMOTES.serious;
    // the listener is a beat behind: gesture weight ramps in
    this.gestureW = clamp01(this.gestureW + (this.speaking ? 0.35 : 0.18));

    const clip = GESTURES[this.gesture] || GESTURES.stand;
    const t = this.speaking ? this.lineT : this.t;
    clip.apply(o, t, 1);

    // listener reaction: a nod whose phase is tied to the current line beat
    if (!this.speaking) {
      const nod = Math.max(0, Math.sin(this.t * 1.35 + this.seed)) ** 5;
      o.head.x += nod * 0.10;
      if (this.reaction > 0) {
        const r = smooth(this.reaction);
        if (this.reactionKind === 'startle') {
          o.spine.x -= 0.12 * r;
          o.head.x -= 0.16 * r;
        } else {
          o.head.x += 0.11 * r;
        }
      }
    }

    // emote posture
    o.spine.x += (em.lean || 0) * 0.6;
    o.chest.x += (em.lean || 0) * 0.4;
    o.head.x += (em.lookDown || 0);
    o.head.z += (em.headTilt || 0) * Math.sin(this.t * 0.7 + this.seed);
    if (em.shiver) {
      const sh = Math.sin(this.t * 9 + this.seed) * 0.012 * em.shiver;
      o.chest.x += sh; o.head.z += sh * 0.8;
    }

    // write the accumulated deltas as rest + delta
    for (const [name, d] of Object.entries(o)) {
      const b = R(name);
      if (!b) continue;
      const r = this.rig.rest[name] || { x: 0, y: 0, z: 0 };
      b.rotation.set(r.x + d.x, r.y + d.y, r.z + d.z);
    }

    // head aiming toward the partner overrides the emote's head delta. If the
    // character is the player and the director has aimed them, skip: the
    // director's world-space yaw will do it via root rotation.
    if (this.lookAt && this.rig.head) {
      const local = this.actor.root.worldToLocal(this.lookAt.clone());
      const yaw = Math.atan2(local.x, local.z);
      const pitch = Math.atan2(-local.y + 1.6, Math.hypot(local.x, local.z));
      const hb = this.rig.neck || this.rig.head;
      const rr = this.rig.rest[this.rig.neck ? 'neck' : 'head'];
      hb.rotation.y = (rr ? rr.y : 0) + THREE.MathUtils.clamp(yaw, -0.9, 0.9) * 0.7;
      hb.rotation.x = (rr ? rr.x : 0) + THREE.MathUtils.clamp(pitch, -0.5, 0.5) * 0.6;
    }

    // ---- mouth ----
    let open = 0;
    if (this.speaking && this.speech) {
      open = mouthAt(this.speech, this.lineT, this.seed);
      // shout emphasis at a '!' or '！' just after the glyph
      const b = this.speech.beats.find(x => this.lineT >= x.t0 && this.lineT < x.t1);
      if (b && '！!'.includes(b.ch)) open = Math.min(1, open * 1.35 + 0.1);
      // close the mouth in the last 0.1 s of the line
      const left = this.lineDur - this.lineT;
      if (left < 0.12) open *= left / 0.12;
    }
    this.rig.setMouth(open);
    this.rig.setBlink(this.blinkK);

    // brow tension from emote — only scans have brows
    for (const [n, s] of [['eyebrow_l', 1], ['eyebrow_r', -1]]) {
      const b = B[n];
      if (!b) continue;
      const r = this.rig.rest[n];
      b.rotation.z = (r ? r.z : 0) + (em.brow || 0) * 0.10 * s;
    }
  }
}

export { GESTURES, EMOTES, mouthAt };