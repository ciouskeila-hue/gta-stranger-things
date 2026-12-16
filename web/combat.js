import * as THREE from './vendor/three.module.min.js';
import { COMBAT_CLIPS, COMBAT_FPS } from './combat-clips.js';

export const FIGHTERS = {
  civilian: { skill: 0.24, block: 0.38, dodge: 0.26, combo: 1, damage: 0.7 },
  nanxi: { skill: 0.64, block: 0.46, dodge: 0.48, combo: 3, damage: 0.9 },
  trained: { skill: 1, block: 0.72, dodge: 0.29, combo: 2, grapple: true, damage: 0.8 },
  player: { skill: 0, block: 0, dodge: 0, combo: 3, damage: 1.2 },
};

const ATTACKS = {
  jab: { damage: 12, rate: 0.99, arc: 0.66, height: [0.6, 1.1] },
  cross: { damage: 17, rate: 1.28, arc: 0.64, height: [0.6, 1.1] },
  kick: { damage: 26, rate: 1.65, arc: 0.56, height: [0.32, 1], heavy: true },
  victory: { damage: 26, rate: 1.35, arc: 0.5, height: [0.32, 1], heavy: true },
  grapple: { damage: 18, rate: 0.96, arc: 0.62, height: [0.45, 1.1], heavy: true },
};
const CHAIN = ['jab', 'cross', 'kick'];
// ---- player-path realism (all gated on a player being attacker or victim; NPC-vs-NPC is unchanged)
// Input buffer (s, relative to the strike's contact frame):
//   press from windup start … contact+0.40 → next link fires at contact+0.18 (hit) / +0.31 (whiff)
//   press after contact+0.40 → queued fresh jab at recovery end (tail+0.07 hit / +0.26 whiff), lives 0.25 s
const BUFFER_CLOSE = 0.40;
const LINK_HIT = 0.18, LINK_WHIFF = 0.31;
const END_HIT = 0.07, END_WHIFF = 0.26;
const RESTART_TTL = 0.25;
// lunge must cover the whole assist range: 2.2 − jab spacing 0.92 + slack 0.05 ≈ 1.33 m (was 0.60 → every jab started
// beyond ~1.5 m stopped short and whiffed, gap ≈ +0.10). 1.35 m over a 0.42 s windup ≈ 3.2 m/s step-in.
const ASSIST = { range: 2.2, cone: 0.68, lunge: 1.35, slack: 0.05 };  // m, cos(47°), m, m
const REACH_FIX = 0.10;          // m, player strikes: max forward correction at the contact frame for pose variance
const GETUP_ARMOR = 0.55;        // s of getup that cannot be hit; 0.55–1.25 s is the vulnerability window
const GETUP_DAMAGE = 1.25;       // damage × during the window; reaction forced to a light stagger (no re-knockdown)
const GUARD_BREAK = { hits: 3, window: 2.0 };   // 3 blocked player hits inside 2.0 s → heavy stagger
const DUEL = { decisiveHp: 25 };     // duel ends only on a finishing blow or a knockdown at/below this hp; earlier knockdowns get up
const COUNTER = { slow: 0.30, fast: 0.12, reach: 0.35, chance: [0.35, 0.60] }; // delay lerp by skill; p = 0.35 + 0.60·skill
const PELVIS_MIN = 0.10, PELVIS_MAX = 1.30;      // m above ground while knocked down / getting up (clip path)
const LEAN = { k: 260, c: 14.5, max: 0.35, kick: { jab: 3.5, cross: 5, kick: 7, victory: 7, grapple: 4 } };  // 1/s², 1/s, rad, rad/s
const FX = {                      // hitStop s, camera shake (game's `shake` units)
  jab: { stop: 0.055, shake: 0.10 }, cross: { stop: 0.070, shake: 0.16 }, kick: { stop: 0.095, shake: 0.26 },
  victory: { stop: 0.095, shake: 0.26 }, grapple: { stop: 0.080, shake: 0.20 },
  block: { stop: 0.035, shake: 0.06 }, guardbreak: { stop: 0.090, shake: 0.20 }, knockdown: { stop: 0.120, shake: 0.30 },
  whiff: { stop: 0, shake: 0 }, dodge: { stop: 0, shake: 0 }, counter: { stop: 0, shake: 0 }, getup: { stop: 0, shake: 0 },
};
const SOUND = { jab: 'punch_light', cross: 'punch_heavy', kick: 'kick_heavy', victory: 'kick_heavy', grapple: 'grapple_throw',
  block: 'block', guardbreak: 'guard_break', whiff: 'whiff', dodge: 'whiff', knockdown: 'body_fall', getup: 'getup', counter: 'grunt' };
const MIN_SPACE = 0.55;
const MAX_FIGHTERS = 24;
const MAX_CONTACTS_PER_TICK = 6;
const GAP = 0.06;
const DODGE_RATE = 2.05;
const PENETRATION = 0.04;
const clamp = THREE.MathUtils.clamp;
const _leanQ = new THREE.Quaternion(), _leanW = new THREE.Quaternion(), _leanD = new THREE.Quaternion();
const lerp = THREE.MathUtils.lerp;
const angle = a => Math.atan2(Math.sin(a), Math.cos(a));
const freshStats = () => ({
  damageFrames: 0, gapMin: null, gapMax: null, worstPenetration: 0, outOfBandDamage: 0,
  rejectedPenetration: 0, rejectedFar: 0,
  playerSwings: 0, playerHits: 0, playerWhiffs: 0, playerDamageFrames: 0, playerDamage: 0, playerGaps: [],
  pelvisClip: { n: 0, min: null, max: null, out: 0 }, pelvisRagdoll: { n: 0, min: null, max: null, out: 0 },
});
const mm = (o, v) => { o.n++; o.min = o.min === null ? v : Math.min(o.min, v); o.max = o.max === null ? v : Math.max(o.max, v); };

const duration = id => (COMBAT_CLIPS[id].loop[1] - COMBAT_CLIPS[id].loop[0]) / COMBAT_FPS;
const noBlock = () => false;
const flat = () => 0;
const ignore = () => {};
const sameDuel = (a, b) => !!(a?.duel && a.duel === b?.duel);
const featured = (a, v) => !!(a?.player || v?.player || sameDuel(a, v));
const committed = f => f.state === 'windup' || f.state === 'strike' || f.state === 'grapple';
const occupies = f => !f.actor.gone && !f.actor.rag && !f.actor.dead && !f.health.rag && f.state !== 'dead' && f.state !== 'knockdown';
const limited = f => !!f.knockback || committed(f) || f.state === 'recover' || f.state === 'block' || f.state === 'dodge'
  || f.state === 'hit-react' || f.state === 'knockdown' || f.state === 'getup';

function endpoint(bones, role) {
  const side = role.endsWith('L') ? 'L' : 'R';
  return role.startsWith('toe') ? bones[role] || bones['foot' + side]
    : bones[role] || bones['forearm' + side]?.children.find(b => b.isBone);
}

export class CombatArena {
  constructor({ ground = flat, blocked = noBlock, onMove = ignore, onHit = ignore, onImpulse = noBlock, onDown = ignore,
    onRise = ignore, onPose = ignore, onContact = ignore, random = Math.random } = {}) {
    this.fighters = [];
    this.ground = ground;
    this.blocked = blocked;
    this.onMove = onMove;
    this.onHit = onHit;
    this.onImpulse = onImpulse;
    this.onDown = onDown;
    this.onRise = onRise;
    this.onPose = onPose;
    this.onContact = onContact;
    this.random = random;
    this.time = 0;
    this.serial = 0;
    this.contactsThisTick = 0;
    this.events = [];
    this.history = [];
    this.firstPlayerDamageT = null;
    this.firstPlayerPressT = null;
    this.stats = freshStats();
    this.rootDelta = new THREE.Vector3();
    this.rootStart = new THREE.Vector3();
    this.tip = new THREE.Vector3();
    this.origin = new THREE.Vector3();
    this.dir = new THREE.Vector3();
    this.a = new THREE.Vector3();
    this.b = new THREE.Vector3();
    this.seg = new THREE.Vector3();
    this.point = new THREE.Vector3();
    this.hitPoint = new THREE.Vector3();
  }

  add(actor, { profile = FIGHTERS.civilian, faction = 'neutral', hostileTo = null, ai = true,
    player = false, health = actor, nonlethal = false, enabled = true } = {}) {
    if (this.fighters.length >= MAX_FIGHTERS || !actor?.root || !actor.bones) return null;
    if (actor.combat?.arena === this) return actor.combat;
    actor.motion?.prepareCombat();
    const bones = actor.bones;
    const head = bones.head?.getWorldPosition(this.a);
    const height = head ? clamp(head.y - actor.root.position.y + 0.13, 1.25, 2.05) : 1.7;
    const hipsY = bones.hips ? bones.hips.getWorldPosition(this.b).y - actor.root.position.y : height * 0.52;
    const marker = {};
    for (const key in ATTACKS) marker[key] = actor.motion?.combatMarker(key);
    const f = {
      arena: this, actor, root: actor.root, p: actor.root.position, bones, marker, profile, faction,
      hostileTo, health, ai, player, nonlethal, enabled, height, hipsY, fallOffset: 0, state: 'idle',
      target: null, grudge: null, duel: null, cease: false, driven: false, guarding: false, buffered: false,
      elapsed: 0, carry: 0, attack: null, chain: 0, serial: 0, pending: false, contactDone: false, whiff: false,
      rootYaw: 0, yaw: 0, strikeYaw: 0, pose: null, poseTime: 0, speed: 0, vx: 0, vz: 0, pushX: 0, pushZ: 0,
      ready: 0, guardUntil: 0, defendAt: 0, defends: 0, attempts: 0, seen: 0, orbit: 1, orbitAt: 0,
      facing: 'front', heavy: false, flinch: 0, pendingDown: false, downAttack: null, physical: false, knockback: null,
      handL: endpoint(bones, 'handL'), handR: endpoint(bones, 'handR'),
      toeL: endpoint(bones, 'toeL'), toeR: endpoint(bones, 'toeR'),
      dx: 0, dz: 0, gap: Infinity, clearance: 0, result: null,
      markerAim: 0, lunge: 0, lungeDone: 0, reachFix: 0, attackT0: 0, pressYaw: 0, restartAt: 0, counterAt: 0,
      blockHits: 0, blockT0: -9, leanA: 0, leanV: 0, leanX: 0, leanZ: 0, leanOn: false, dirReact: false,
      lastAttacker: null, lastLatency: null, pelvisRel: null, getupHit: false,
      hp0: health.hp, lunge0: 0, tgt0x: 0, tgt0z: 0, lungeMoved: 0,
    };
    actor.combat = f;
    this.fighters.push(f);
    return f;
  }

  remove(f) {
    const index = this.fighters.indexOf(f);
    if (index < 0) return;
    this.clearKnockback(f);
    this.fighters.splice(index, 1);
    if (f.actor.combat === f) f.actor.combat = null;
    f.actor.motion?.combatPose(null);
    for (const other of this.fighters) {
      if (other.target === f) other.target = null;
      if (other.grudge === f) other.grudge = null;
    }
  }

  reset(f) {
    if (!f) return;
    this.clearKnockback(f);
    this.enter(f, 'idle');
    f.target = f.grudge = null;
    f.attack = f.pose = f.downAttack = null;
    f.guarding = f.driven = f.pending = f.buffered = f.cease = f.physical = f.pendingDown = false;
    f.speed = f.vx = f.vz = f.pushX = f.pushZ = f.ready = f.defendAt = f.guardUntil = f.flinch = 0;
    f.lunge = f.lungeDone = f.restartAt = f.counterAt = f.leanA = f.leanV = 0;
    f.leanOn = f.dirReact = false;
    f.actor.motion?.combatPose(null);
  }

  clearKnockback(f) {
    if (!f?.knockback) return;
    f.knockback.destroy();
    f.knockback = null;
  }

  locks(f) { return !!f && limited(f); }

  hostile(f, other) {
    return other === f.grudge || f.hostileTo?.has(other.faction)
      || (!f.grudge && f.faction === 'crowd' && f.actor.hostile && other.player);
  }

  viable(f) { return !!f && f.enabled && occupies(f) && !f.actor.rising && !f.health.rising && f.health.hp > 0; }

  // a fighter getting up can only be hit by the player, and only after GETUP_ARMOR
  hittableGetup(attacker, v) { return v.state === 'getup' && !!attacker?.player && !v.physical && v.elapsed >= GETUP_ARMOR; }

  chooseTarget(f, yaw, manual = false) {
    let target = null, best = manual ? ASSIST.range ** 2 : 14 ** 2;
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    for (const other of this.fighters) {
      if (other === f || !this.viable(other) || other.state === 'getup' && !(manual && this.hittableGetup(f, other))
        || other.faction === f.faction && other.faction !== 'neutral') continue;
      if (!manual && (f.cease || !this.hostile(f, other))) continue;
      const dx = other.p.x - f.p.x, dz = other.p.z - f.p.z;
      const d2 = dx * dx + dz * dz;
      if (d2 >= best || Math.abs(other.p.y - f.p.y) > 0.85) continue;
      if (manual && (fx * dx + fz * dz) < ASSIST.cone * Math.sqrt(d2)) continue;
      target = other; best = d2;
    }
    return target;
  }

  enter(f, state) {
    f.state = state;
    f.elapsed = 0;
    f.carry = 0;
    if (state !== 'windup') f.pending = false;
    if (state !== 'hit-react') f.dirReact = false;
  }

  emit(type, a, v, attack = null, damage = 0, gap = Infinity, point = null) {
    const pv = !!(a?.player || v?.player);
    const fx = FX[type === 'hit' ? attack : type] || FX.whiff;
    const ev = {
      t: +this.time.toFixed(3), type, attack, damage: +damage.toFixed(2), gap: Number.isFinite(gap) ? +gap.toFixed(3) : null,
      byPlayer: !!a?.player, toPlayer: !!v?.player, pv,
      hitStop: pv ? fx.stop : 0, shake: pv ? fx.shake : fx.shake * 0.3,
      sound: SOUND[type === 'hit' ? attack : type] || null,
      point: point ? [+point.x.toFixed(3), +point.y.toFixed(3), +point.z.toFixed(3)] : v ? [+v.p.x.toFixed(3), +(v.p.y + 1).toFixed(3), +v.p.z.toFixed(3)] : null,
      victimHp: v ? +v.health.hp.toFixed(1) : null, victimState: v ? v.state : null,
    };
    const S = this.stats;
    if (a?.player && (type === 'hit' || type === 'block' || type === 'whiff' || type === 'dodge')) {
      if (type === 'hit' || type === 'block') { S.playerHits++; S.playerDamage = +(S.playerDamage + damage).toFixed(2); if (damage > 0) S.playerDamageFrames++; }
      else S.playerWhiffs++;
      S.playerGaps.push(Number.isFinite(gap) ? +gap.toFixed(3) : null);
      if (S.playerGaps.length > 16) S.playerGaps.shift();
    }
    if ((type === 'hit' || type === 'block') && Number.isFinite(gap)) {
      S.damageFrames++;
      S.gapMin = S.gapMin === null ? gap : Math.min(S.gapMin, gap);
      S.gapMax = S.gapMax === null ? gap : Math.max(S.gapMax, gap);
      S.worstPenetration = Math.max(S.worstPenetration, -gap);
      if (gap > GAP + 1e-9 || gap < -PENETRATION - 1e-9) S.outOfBandDamage++;
    } else if (type === 'whiff' && Number.isFinite(gap)) {
      if (gap < -PENETRATION) S.rejectedPenetration++; else if (gap > GAP) S.rejectedFar++;
    }
    // AI-vs-AI duel: no global hitStop (would freeze the player's world) - freeze just the two fighters
    if (fx.stop && !pv && sameDuel(a, v)) { ev.localStop = fx.stop; a.stopUntil = v.stopUntil = Math.max(v.stopUntil || 0, this.time + fx.stop); }
    this.events.push(ev);
    if (this.events.length > 64) this.events.shift();
    this.history.push(ev);
    if (this.history.length > 32) this.history.shift();
    return ev;
  }

  drainEvents() { const e = this.events; this.events = []; return e; }

  counterDelay(v) { return lerp(COUNTER.slow, COUNTER.fast, v.profile.skill); }

  armCounter(v, attacker) {
    if (!v || !v.ai || !(attacker?.player || sameDuel(attacker, v)) || v.counterAt) return;
    const r = (v.duel?.random || this.random)();
    if (r > COUNTER.chance[0] + COUNTER.chance[1] * v.profile.skill) return;
    v.counterAt = this.time + this.counterDelay(v);
    if (v.state === 'block' && !v.guarding) v.guardUntil = Math.min(v.guardUntil, v.counterAt);
  }

  start(f, id, target, yaw, chain = 0) {
    if (!f.marker[id] || !f.actor.motion || !this.viable(f)) return false;
    if (target && this.attackers(target) >= 2) return false;
    f.target = target;
    if (!f.attack) f.attempts++;
    f.attack = id;
    f.chain = chain;
    f.serial = ++this.serial;
    f.contactDone = f.whiff = f.pending = f.buffered = false;
    f.result = null;
    f.gap = Infinity;
    f.clearance = 0;
    f.vx = f.vz = f.speed = 0;
    const marker = f.marker[id];
    const aim = Math.atan2(marker.x, marker.z);
    const aimAt = target ? Math.atan2(target.p.x - f.p.x, target.p.z - f.p.z) : yaw;
    f.strikeYaw = aimAt;
    f.markerAim = aim;
    f.yaw = f.rootYaw = aimAt - aim;
    f.attackT0 = this.time;
    f.lunge = f.lungeDone = f.reachFix = f.lunge0 = f.lungeMoved = 0;
    if (target) { f.tgt0x = target.p.x; f.tgt0z = target.p.z; }
    if (f.player && target) {
      // strike magnetism: close the gap to the attack's own spacing during windup (≤ 0.60 m)
      const d = Math.hypot(target.p.x - f.p.x, target.p.z - f.p.z);
      f.lunge = f.lunge0 = clamp(d - this.getSpacing(f, target, id) + ASSIST.slack, 0, ASSIST.lunge);
      this.stats.playerSwings++;
    }
    if (f.player && this.firstPlayerPressT === null) this.firstPlayerPressT = this.time;
    this.enter(f, 'windup');
    return true;
  }

  press(f, yaw) {
    if (!f || !this.viable(f)) return false;
    f.pressYaw = yaw;
    if (f.attack && (committed(f) || f.state === 'recover')) {
      const contact = f.marker[f.attack].time / ATTACKS[f.attack].rate;
      const late = f.contactDone && f.elapsed > contact + BUFFER_CLOSE;
      if (!late && f.chain < f.profile.combo - 1) { f.buffered = true; return true; }
      f.restartAt = this.time;                     // too late to link (or chain finished): fresh jab at recovery end
      return true;
    }
    if (f.state === 'hit-react' || f.state === 'dodge') { if (f.player) { f.restartAt = this.time; return true; } return false; }
    if (limited(f) && f.state !== 'block') return false;
    return this.start(f, 'jab', this.chooseTarget(f, yaw, true), yaw);
  }

  guard(f, held) { if (f) f.guarding = held; }

  dodge(f, yaw) {
    if (!f || !this.viable(f) || limited(f) && f.state !== 'block') return false;
    this.enter(f, 'dodge');
    f.rootYaw = f.yaw = yaw + f.orbit * 1.78;
    f.vx = f.vz = f.speed = 0;
    return true;
  }

  attackers(target) {
    let count = 0;
    for (const f of this.fighters) if (f.target === target && committed(f)) count++;
    return count;
  }

  turn(f, yaw, dt, rate = 7) {
    const d = angle(yaw - f.root.rotation.y);
    f.root.rotation.y += clamp(d, -dt * rate, dt * rate);
  }

  // Every ground displacement, including an attack lunge, uses the same body
  // separation. A substep is shorter than a body radius even on a slow frame.
  move(f, dx, dz, countSpeed = false) {
    if (f.knockback || Math.abs(dx) + Math.abs(dz) < 1e-6) return 0;
    const p = f.p, x0 = p.x, z0 = p.z;
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.19));
    for (let i = 0; i < steps; i++) {
      let x = p.x + dx / steps, z = p.z + dz / steps;
      if (this.blocked(x, p.z)) x = p.x;
      if (this.blocked(x, z)) z = p.z;
      for (const other of this.fighters) {
        if (other === f || !other.enabled || !occupies(other) || Math.abs(p.y - other.p.y) > 0.72) continue;
        const rx = x - other.p.x, rz = z - other.p.z, square = rx * rx + rz * rz;
        if (square >= MIN_SPACE ** 2) continue;
        const oldX = p.x - other.p.x, oldZ = p.z - other.p.z;
        const d = Math.hypot(oldX, oldZ);
        if (square < 1e-8 || rx * oldX + rz * oldZ < 0) {
          x = other.p.x + (d ? oldX / d : 1) * MIN_SPACE;
          z = other.p.z + (d ? oldZ / d : 0) * MIN_SPACE;
        } else {
          const ratio = MIN_SPACE / Math.sqrt(square);
          x = other.p.x + rx * ratio;
          z = other.p.z + rz * ratio;
        }
      }
      if (!this.blocked(x, z)) { p.x = x; p.z = z; }
    }
    p.y = countSpeed ? this.ground(p.x, p.z) : Math.max(p.y, this.ground(p.x, p.z));
    this.onMove(f);
    return Math.hypot(p.x - x0, p.z - z0);
  }

  getSpacing(f, other, id) {
    const marker = f.marker[id];
    const reach = marker ? Math.hypot(marker.x, marker.z) : 0.63;
    return Math.max(0.64, reach + (id === 'grapple' ? 0.07 : 0.285) + (other.height - 1.6) * 0.12);
  }

  steer(f, dt) {
    if (!this.viable(f) || limited(f) || !f.ai) return;
    const previous = f.target;
    f.target = this.chooseTarget(f, f.root.rotation.y);
    const other = f.target;
    if (!other) { f.state = 'idle'; f.speed = 0; return; }
    if (previous !== other) f.ready = this.time + lerp(0.35, 0.18, f.profile.skill);
    const dx = other.p.x - f.p.x, dz = other.p.z - f.p.z;
    const d = Math.hypot(dx, dz) || 0.001, nx = dx / d, nz = dz / d;
    const yaw = Math.atan2(dx, dz), facing = Math.abs(angle(yaw - f.root.rotation.y));
    const reaction = lerp(0.35, 0.18, f.profile.skill);

    // counterattack the player after a block / dodge, or between the player's combos
    if (f.counterAt && this.time >= f.counterAt) {
      f.counterAt = 0;
      if ((other.player || sameDuel(f, other)) && this.attackers(other) < 2 && !other.pendingDown && facing < (sameDuel(f, other) ? 1.9 : 1.2)) {   // duel: post-dodge counters; start() re-aims
        const cid = f.marker.cross ? 'cross' : 'jab';
        if (d < this.getSpacing(f, other, cid) + COUNTER.reach && this.start(f, cid, other, yaw, cid === 'cross' ? 1 : 0)) {
          this.emit('counter', f, other, cid);
          return;
        }
      }
    }

    if (other.state === 'windup' && other.target === f && f.seen !== other.serial && facing < 1.05 && d < 2.7) {
      f.seen = other.serial;
      f.defendAt = this.time + reaction;
    }
    if (f.defendAt && this.time >= f.defendAt) {
      f.defendAt = 0;
      if (committed(other) && !other.contactDone && other.target === f) {   // windup often ends before the reaction delay
        const r = (f.duel?.random || this.random)();
        if (r < f.profile.dodge * (other.attack === 'grapple' ? 1.8 : 0.77)) { this.dodge(f, yaw); return; }
        if (r < f.profile.block && other.attack !== 'grapple') {
          this.enter(f, 'block');
          f.guardUntil = this.time + 0.57;
          f.yaw = f.rootYaw = yaw;   // square the guard to the incoming strike (was blocking at 1.9 rad off-axis)
          return;
        }
      }
    }

    if (this.time >= f.orbitAt) {
      f.orbit *= -1;
      f.orbitAt = this.time + 1.5 + (f.duel?.random || this.random)() * 1.5;
    }
    const canCommit = this.attackers(other) < 2;
    const exposed = other.state === 'recover' && other.whiff || other.state === 'hit-react';
    let id = 'jab';
    if (f.profile.grapple && f.marker.grapple && (other.defends >= 2 || other.state === 'block' && d > 1.15 || f.attempts % 6 === 3)) id = 'grapple';
    else if (f.profile.combo >= 3 && f.marker.kick && (exposed && d > 0.92 || f.attempts > 3 && f.attempts % 5 === 4)) id = 'kick';
    else if (f.defends && f.marker.cross) id = 'cross';
    const spacing = this.getSpacing(f, other, id);
    const slot = canCommit ? 0 : 0.44;
    const minRange = id === 'grapple' ? 0.92 : spacing - 0.23;
    if (canCommit && d < spacing + (id === 'grapple' ? 0.17 : 0.035) && d > minRange && facing < 0.45
      && this.time >= f.ready && !other.pendingDown) {
      if (this.start(f, id, other, yaw, id === 'cross' ? 1 : id === 'kick' ? 2 : 0)) return;
    }
    let radial = clamp((d - spacing - slot) * 3.1, -0.83, 1.55);
    const waiting = this.time < f.ready - 0.12;
    if (waiting && d < spacing + 0.18) radial = Math.min(radial, -0.40);
    const orbit = (d > spacing + 0.66 ? 0.29 : canCommit && !waiting ? 0.13 : 0.72) * f.orbit;
    const vx = nx * radial + nz * orbit, vz = nz * radial - nx * orbit;
    f.vx = lerp(f.vx, vx, Math.min(1, 9 * dt));
    f.vz = lerp(f.vz, vz, Math.min(1, 9 * dt));
    const wantsWalk = Math.hypot(f.vx, f.vz) > 0.20;
    const moveYaw = Math.atan2(f.vx, f.vz);
    const walkFacing = wantsWalk && (waiting || Math.abs(d - spacing) > 0.13 || !canCommit);
    const reverse = walkFacing && d < spacing + 0.3 && Math.abs(angle(moveYaw - yaw)) > 2.16;
    const heading = walkFacing ? moveYaw + (reverse ? Math.PI : 0) : yaw;
    this.turn(f, heading, dt);
    const travelYaw = f.root.rotation.y + (reverse ? Math.PI : 0);
    const turnError = Math.abs(angle(moveYaw - travelYaw));
    const stride = wantsWalk ? Math.hypot(f.vx, f.vz) * dt * clamp(1 - turnError / 1.4, 0, 1) : 0;
    const moved = this.move(f, Math.sin(travelYaw) * stride, Math.cos(travelYaw) * stride, true);
    f.speed = moved / Math.max(dt, 1e-5) * (reverse ? -1 : 1);
    f.state = moved > 0.17 * dt ? d > spacing + 0.42 ? 'advance' : 'circle' : 'combat-idle';
  }

  rootMotion(f, id, from, to) {
    const motion = f.actor.motion;
    if (!motion) return;
    motion.combatRoot(id, from, this.rootStart);
    const delta = motion.combatRoot(id, to, this.rootDelta).sub(this.rootStart);
    const sin = Math.sin(f.rootYaw), cos = Math.cos(f.rootYaw);
    this.move(f, delta.x * cos + delta.z * sin, delta.z * cos - delta.x * sin, true);
  }

  advance(f, dt) {
    f.pending = false;
    const before = f.elapsed;
    const t = before + dt + f.carry;
    f.carry = 0;
    f.elapsed = t;
    f.flinch = Math.max(0, f.flinch - dt * 5);
    if (f.actor.gone || !f.enabled) return;
    if (f.actor.dead || f.health.hp <= 0 && f.state !== 'dead') { this.enter(f, 'dead'); return; }
    if (f.actor.rag && !f.physical || f.actor.rising && !f.physical) { this.reset(f); return; }
    if (f.leanOn) {
      const n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n;
      for (let i = 0; i < n; i++) { f.leanV += (-LEAN.k * f.leanA - LEAN.c * f.leanV) * h; f.leanA += f.leanV * h; }
      f.leanA = clamp(f.leanA, -LEAN.max, LEAN.max);
      if (Math.abs(f.leanA) < 1e-3 && Math.abs(f.leanV) < 0.02) { f.leanA = f.leanV = 0; f.leanOn = false; }
    }
    if (f.pushX || f.pushZ) {
      this.move(f, f.pushX * dt, f.pushZ * dt);
      const decay = Math.exp(-dt * 12);
      f.pushX *= decay; f.pushZ *= decay;
      if (Math.abs(f.pushX) + Math.abs(f.pushZ) < 0.02) f.pushX = f.pushZ = 0;
    }
    if (f.attack && (committed(f) || f.state === 'recover')) {
      const id = f.attack, attack = ATTACKS[id], marker = f.marker[id];
      const contact = marker.time / attack.rate;
      let end = t;
      if (!f.contactDone && t >= contact && this.contactsThisTick < MAX_CONTACTS_PER_TICK) {
        end = contact;
        f.carry = t - contact;
        f.state = id === 'grapple' ? 'grapple' : 'strike';
        f.pending = true;
        this.contactsThisTick++;
      } else if (!f.contactDone && t >= contact) end = Math.max(before, contact - 1e-5);
      f.elapsed = end;
      if (f.player && !f.contactDone) {
        // track the target until the contact frame, and lunge along the strike line
        if (this.viable(f.target)) {
          const aimAt = Math.atan2(f.target.p.x - f.p.x, f.target.p.z - f.p.z);
          f.strikeYaw = aimAt;
          f.yaw = f.rootYaw = aimAt - f.markerAim;
          // in game the target keeps walking / backing off during the 0.42 s windup; the lunge was sized once at
          // press time, so a retreating target left the fist ~0.10 m short (4 whiffs, gap 0.104). Add the target's
          // drift along the strike line since start (clip root motion is already in the spacing → no double count).
          const drift = (f.target.p.x - f.tgt0x) * Math.sin(aimAt) + (f.target.p.z - f.tgt0z) * Math.cos(aimAt);
          f.lunge = clamp(f.lunge0 + drift, f.lungeDone, ASSIST.lunge);
        }
        if (f.lunge > 0) {
          const want = f.lunge * THREE.MathUtils.smoothstep(end / contact, 0, 1);
          const stepL = want - f.lungeDone;
          if (stepL > 1e-4) { f.lungeMoved += this.move(f, Math.sin(f.strikeYaw) * stepL, Math.cos(f.strikeYaw) * stepL, true); f.lungeDone = want; }
        }
      }
      this.turn(f, f.yaw, dt, 13);
      const tail = duration(id) / attack.rate;
      this.rootMotion(f, id, Math.min(before, tail) * attack.rate, Math.min(end, tail) * attack.rate);
      f.pose = id;
      f.poseTime = Math.min(end * attack.rate, duration(id));
      if (f.contactDone && end > contact + (id === 'grapple' ? 0.20 : 0.07)) f.state = 'recover';
      if (f.state !== 'recover') return;
      const next = CHAIN[f.chain + 1];
      const chainAt = id === 'kick' || id === 'grapple' ? tail : Math.min(tail, contact + (f.whiff ? LINK_WHIFF : LINK_HIT));
      const nextTarget = this.viable(f.target) ? f.target : null;
      const aiChain = f.ai && nextTarget && f.result === 'hit' && f.chain + 1 < f.profile.combo;
      if (next && end >= chainAt && (f.buffered || aiChain) && this.start(f, next, nextTarget, f.strikeYaw, f.chain + 1)) return;
      if (end > tail + (f.whiff ? END_WHIFF : END_HIT)) {
        f.attack = null;
        f.ready = this.time + (f.whiff ? 0.46 : 0.17) + (f.duel?.random || this.random)() * 0.34;
        this.enter(f, 'combat-idle');
        // the player's combo is over: the opponent gets its turn
        if (f.player && this.viable(f.target)) this.armCounter(f.target, f);
      }
      return;
    }
    switch (f.state) {
      case 'dodge':
        this.turn(f, f.yaw, dt, 12);
        this.rootMotion(f, 'dodge', before * DODGE_RATE, t * DODGE_RATE);
        f.pose = 'dodge'; f.poseTime = t * DODGE_RATE;
        if (f.poseTime >= duration('dodge')) this.enter(f, 'combat-idle');
        return;
      case 'block':
        f.pose = 'block'; f.poseTime = Math.min(t, 11 / COMBAT_FPS);
        if (!f.guarding && this.time >= f.guardUntil) this.enter(f, 'combat-idle');
        return;
      case 'hit-react': {
        const id = f.heavy ? 'reactHeavy' : 'reactLight';
        if (f.dirReact) this.turn(f, f.yaw, dt, 9);        // spun toward the hit (player fights)
        f.pose = id; f.poseTime = t;
        if (f.pendingDown && t >= 0.22) this.knockdown(f);
        else if (t >= duration(id)) this.enter(f, 'combat-idle');
        return;
      }
      case 'knockdown':
        if (f.physical) f.pose = null;
        else {
          f.pose = 'fall'; f.poseTime = Math.min(t * 1.45, duration('fall'));
          this.rootMotion(f, 'fall', before * 1.45, f.poseTime);
        }
        if (t >= 2.05 && (!f.physical || this.onRise(f) !== false)) {
          this.enter(f, 'getup');
          this.emit('getup', f.lastAttacker, f);
        }
        return;
      case 'getup':
        if (!f.physical) {
          f.pose = 'fall'; f.poseTime = Math.max(0, duration('fall') - t * 1.65);
          this.rootMotion(f, 'fall', Math.max(0, duration('fall') - before * 1.65), f.poseTime);
        } else f.pose = null;
        if (t > 1.25 && !f.actor.rising) { f.physical = false; this.enter(f, 'combat-idle'); }
        return;
      case 'dead': return;
      default:
        if (f.player && f.restartAt) {
          const fresh = this.time - f.restartAt <= RESTART_TTL;
          f.restartAt = 0;
          if (fresh && this.start(f, 'jab', this.chooseTarget(f, f.pressYaw, true), f.pressYaw)) return;
        }
        if (f.guarding) { this.enter(f, 'block'); f.pose = 'block'; f.poseTime = 0; return; }
        f.pose = f.state === 'combat-idle' && f.target ? 'guard' : null;
        f.poseTime = f.pose ? Math.min(0.9, f.elapsed) : 0;
    }
  }

  vulnerableHeight(v, attack, h) {
    const ample = v.height * attack.height[1];
    return h > v.p.y + v.height * attack.height[0] && h < v.p.y + ample;
  }

  capsule(boneA, boneB, radius) {
    if (!boneA || !boneB) return Infinity;
    boneA.getWorldPosition(this.a);
    boneB.getWorldPosition(this.b);
    this.seg.subVectors(this.b, this.a);
    const u = clamp(this.point.subVectors(this.tip, this.a).dot(this.seg) / Math.max(1e-6, this.seg.lengthSq()), 0, 1);
    this.point.copy(this.a).addScaledVector(this.seg, u);
    return this.tip.distanceTo(this.point) - radius;
  }

  contactGap(v, blocked) {
    const b = v.bones, radius = v.height * 0.123;
    let gap = this.capsule(b.hips, b.neck || b.chest || b.head, radius);
    const head = this.capsule(b.neck || b.head, b.head, v.height * 0.082);
    gap = Math.min(gap, head);
    if (blocked) {
      const l = this.capsule(b.forearmL, v.handL, 0.081);
      const r = this.capsule(b.forearmR, v.handR, 0.081);
      gap = Math.min(gap, l, r);
    }
    return gap;
  }

  resolve(f) {
    const id = f.attack;
    if (!f.pending || !id) return;
    f.pending = false;
    f.contactDone = true;
    const def = COMBAT_CLIPS[id], atk = ATTACKS[id];
    const v = f.target || (!f.ai ? this.chooseTarget(f, f.strikeYaw, true) : null);
    const limb = f[def.limb];
    const side = def.limb.endsWith('L') ? 'L' : 'R';
    const foot = def.limb.startsWith('toe');
    const from = f.bones[(foot ? 'foot' : 'forearm') + side];
    let outcome = 'miss', damage = 0, gap = Infinity;
    const hpBefore = v ? v.health.hp : null;
    this.dir.set(Math.sin(f.strikeYaw), 0, Math.cos(f.strikeYaw));
    this.tip.copy(f.p).addScaledVector(this.dir, 0.55).setY(f.p.y + 1.15);
    if (limb && from && limb !== from) {
      limb.getWorldPosition(this.tip);
      from.getWorldPosition(this.origin);
      this.tip.addScaledVector(this.origin.sub(this.tip).normalize(), -(foot ? 0.045 : 0.074));
    }
    if (this.viable(v) && (v.state !== 'getup' || this.hittableGetup(f, v))) {
      const dx = v.p.x - f.p.x, dz = v.p.z - f.p.z, d = Math.hypot(dx, dz);
      const facing = Math.atan2(dx, dz), incoming = facing + Math.PI;
      const arc = Math.cos(facing - f.strikeYaw);
      const guarding = v.state === 'block' && id !== 'grapple' && Math.abs(angle(incoming - v.root.rotation.y)) < 1.13;
      const dodgeTime = v.elapsed * DODGE_RATE / duration('dodge');
      const evades = v.state === 'dodge' && dodgeTime >= 1 / 3 && dodgeTime <= 2 / 3;
      const reach = Math.hypot(f.marker[id].x, f.marker[id].z);
      if (d <= reach + 0.41 && arc >= atk.arc && this.vulnerableHeight(v, atk, this.tip.y)
        && !this.blocked(f.p.x + dx * 0.5, f.p.z + dz * 0.5)) {
        gap = this.contactGap(v, guarding);
        const impulse = this.dir.set(dx / Math.max(0.001, d), 0, dz / Math.max(0.001, d));
        if (gap < -PENETRATION) {
          // Oblique contacts can take more travel than the measured depth.
          this.origin.copy(this.tip);
          let stop = 0;
          do {
            stop += Math.min(0.105, -gap - 0.015);
            this.tip.copy(this.origin).addScaledVector(impulse, -stop);
            gap = this.contactGap(v, guarding);
          } while (gap < -PENETRATION && stop < reach + GAP);
          this.a.copy(f.p);
          f.clearance = this.move(f, -impulse.x * stop, -impulse.z * stop, true);
          this.tip.subVectors(f.p, this.a).add(this.origin);
          gap = this.contactGap(v, guarding);
        }
        if ((f.player || sameDuel(f, v)) && gap > GAP && gap <= GAP + REACH_FIX) {
          // clip/stance variance left the fist a few cm short: close it along the strike line (mirror of the back-off above)
          const want = Math.min(REACH_FIX, gap - GAP * 0.5);
          this.a.copy(f.p);
          f.reachFix = this.move(f, impulse.x * want, impulse.z * want, true);
          this.tip.add(this.origin.subVectors(f.p, this.a));
          gap = this.contactGap(v, guarding);
        }
        if (evades) outcome = 'dodge';
        if (!evades && gap <= GAP && gap >= -PENETRATION) {
          outcome = guarding ? 'block' : 'hit';
          damage = atk.damage * f.profile.damage * (guarding ? 0.23 : 1);
          const finishes = v.nonlethal && v.health.hp - damage <= 11;
          v.finishBlow = finishes && !guarding;
          damage = this.hurt(v, f, (atk.heavy || finishes) && !guarding, guarding, damage, this.tip, impulse);
          if (f.player && this.firstPlayerDamageT === null) this.firstPlayerDamageT = this.time;
        }
      }
    }
    f.result = outcome;
    f.gap = gap;
    f.whiff = outcome === 'miss' || outcome === 'dodge';
    if (f.player) f.lastLatency = { attack: id, contactAfterStart: +(this.time - f.attackT0).toFixed(3), outcome, gap: Number.isFinite(gap) ? +gap.toFixed(3) : null, lunge: +f.lungeDone.toFixed(3), lungeWant: +f.lunge.toFixed(3), reachFix: +f.reachFix.toFixed(3),
      lungeMoved: +f.lungeMoved.toFixed(3), target: v ? this.fighters.indexOf(v) : -1,
      hpBefore: hpBefore !== null ? +hpBefore.toFixed(1) : null, hpDelta: v && hpBefore !== null ? +(hpBefore - v.health.hp).toFixed(1) : null,
      inBand: Number.isFinite(gap) && gap <= GAP && gap >= -PENETRATION };
    if (outcome === 'dodge' && v) this.armCounter(v, f);
    this.emit(outcome === 'miss' ? 'whiff' : outcome, f, v, id, damage, gap, this.tip);
    this.onContact(f, v, def.contact, outcome, damage, gap, this.tip, this.dir);
  }

  // returns the damage actually applied
  hurt(v, attacker, heavy, blocked, damage, point, dir) {
    const pv = featured(attacker, v);
    let guardBreak = false;
    if (blocked && (attacker.player || sameDuel(attacker, v))) {
      v.blockHits = this.time - v.blockT0 < GUARD_BREAK.window ? v.blockHits + 1 : 1;
      if (v.blockHits === 1) v.blockT0 = this.time;
      if (v.blockHits >= GUARD_BREAK.hits) { guardBreak = true; v.blockHits = 0; v.guardUntil = 0; }
    }
    v.getupHit = false;
    if (v.state === 'getup' && this.hittableGetup(attacker, v)) {
      damage *= GETUP_DAMAGE; heavy = false; v.getupHit = true;
    }
    const reduction = attacker.nonlethal || v.nonlethal ? 1 : 0;
    v.health.hp = Math.max(reduction, v.health.hp - damage);
    v.lastAttacker = attacker;
    if (blocked) v.defends++;
    if (!v.cease) v.grudge = attacker;
    const side = angle(Math.atan2(-dir.x, -dir.z) - v.root.rotation.y);
    v.facing = Math.abs(side) < Math.PI / 4 ? 'front' : Math.abs(side) > Math.PI * 0.75 ? 'back' : side > 0 ? 'left' : 'right';
    v.flinch = blocked && !guardBreak ? 0.22 : 1;
    const push = blocked && !guardBreak ? 0.61 : heavy ? 1.9 : attacker.attack === 'cross' ? 1.65 : 0.85;
    if (v.health.hp > 0 && !this.onImpulse(v, dir, push)) {
      v.pushX += dir.x * push;
      v.pushZ += dir.z * push;
    }
    if (pv) {
      // torso lean spring away from the hit (procedural offset on the chest bone)
      v.leanV += (LEAN.kick[attacker.attack] || 4) * (blocked && !guardBreak ? 0.35 : 1);
      v.leanX = dir.x; v.leanZ = dir.z; v.leanOn = true;
    }
    this.onHit(v, attacker, blocked, damage, point, dir);
    if (guardBreak) this.emit('guardbreak', attacker, v, attacker.attack, damage, Infinity, point);
    if (blocked && !guardBreak) this.armCounter(v, attacker);
    const stagger = !blocked || guardBreak;
    if (v.health.hp <= 0 || heavy || stagger && !(committed(v) && (v.contactDone || v.pending))) {
      v.attack = null; v.buffered = false; v.heavy = heavy || guardBreak; v.pendingDown = heavy;
      v.downAttack = heavy ? attacker.attack : null;
      v.speed = v.vx = v.vz = 0;
      v.dx = dir.x; v.dz = dir.z;
      if (v.health.hp <= 0) {
        this.enter(v, 'dead');
        this.onDown(v, dir, true);
      } else {
        if (v.getupHit) v.physical = false;
        this.enter(v, 'hit-react');
        if (pv) { v.yaw = Math.atan2(-dir.x, -dir.z); v.dirReact = true; }
      }
    }
    return damage;
  }

  knockdown(f) {
    const attack = f.downAttack;
    f.downAttack = null;
    f.pendingDown = false;
    this.enter(f, 'knockdown');
    f.rootYaw = Math.atan2(-f.dx, -f.dz);
    f.physical = !!this.onDown(f, this.dir.set(f.dx, 0, f.dz), false, attack);
    this.emit('knockdown', f.lastAttacker, f, attack);
    if (f.duel && !f.duel.loser && (f.finishBlow || f.health.hp <= DUEL.decisiveHp)) {
      f.duel.decisive = true;
      f.duel.loser = f;
      f.duel.winner = f.duel.a === f ? f.duel.b : f.duel.a;
      f.duel.a.cease = f.duel.b.cease = true;
      f.duel.a.target = f.duel.b.target = null;
    }
  }

  // The fall clip's retargeted hips track rises above standing height
  // (measured 2.579m), leaving the loser floating inverted. While knocked
  // down / getting up without ragdoll physics, shift the root down by the
  // excess so hips never exceed standing height; restore afterwards.
  // Also clamps from below: pelvis stays within [PELVIS_MIN, min(standing, PELVIS_MAX)] above ground.
  groundFall(f) {
    if (f.physical || (f.state !== 'knockdown' && f.state !== 'getup') || !f.bones.hips) return;
    const groundY = this.ground(f.p.x, f.p.z);
    f.p.y = groundY;
    f.root.updateMatrixWorld(true);
    const rel = f.bones.hips.getWorldPosition(this.a).y - groundY;
    const hi = Math.min(f.hipsY, PELVIS_MAX);
    if (rel > hi) f.p.y = groundY - (rel - hi);
    else if (rel < PELVIS_MIN) f.p.y = groundY + (PELVIS_MIN - rel);
    f.pelvisRel = clamp(rel, PELVIS_MIN, hi);
    f.root.updateMatrixWorld(true);
  }

  applyLean(f) {
    const bone = f.bones.chest || f.bones.spine;
    if (!bone || Math.abs(f.leanA) < 1e-3) return;
    this.a.set(f.leanZ, 0, -f.leanX);                    // axis = up × hitDir → torso tips along the hit
    if (this.a.lengthSq() < 1e-8) return;
    this.a.normalize();
    const R = _leanQ.setFromAxisAngle(this.a, f.leanA);
    bone.getWorldQuaternion(_leanW);
    _leanD.copy(_leanW).invert().multiply(R).multiply(_leanW);
    bone.quaternion.multiply(_leanD);
  }

  trackPelvis(f) {
    f.bones.hips.getWorldPosition(this.b);
    const y = this.b.y - this.ground(this.b.x, this.b.z);
    const o = f.physical || f.actor.rag || f.health.rag ? this.stats.pelvisRagdoll : this.stats.pelvisClip;
    mm(o, +y.toFixed(4));
    if (y < PELVIS_MIN - 1e-6 || y > PELVIS_MAX + 1e-6) o.out++;
  }

  resetStats() {
    this.stats = freshStats(); this.firstPlayerDamageT = this.firstPlayerPressT = null;
    for (const f of this.fighters) f.hp0 = f.health.hp;        // hp delta baseline for meleeProbe
  }

  // numeric dump for the reviewer (__game.meleeProbe)
  probe(opts) {
    if (opts && opts.reset) this.resetStats();
    const r3 = v => [+v.x.toFixed(3), +v.y.toFixed(3), +v.z.toFixed(3)];
    return {
      time: +this.time.toFixed(3), firstPlayerPressT: this.firstPlayerPressT, firstPlayerDamageT: this.firstPlayerDamageT,
      timeToFirstDamage: this.firstPlayerDamageT !== null && this.firstPlayerPressT !== null ? +(this.firstPlayerDamageT - this.firstPlayerPressT).toFixed(3) : null,
      band: { gap: GAP, penetration: PENETRATION, pelvis: [PELVIS_MIN, PELVIS_MAX] },
      stats: JSON.parse(JSON.stringify(this.stats)),
      fighters: this.fighters.map(f => {
        let pelvis = null;
        if (f.bones.hips) pelvis = +(f.bones.hips.getWorldPosition(this.b).y - this.ground(f.p.x, f.p.z)).toFixed(3);
        return {
          player: f.player, faction: f.faction, state: f.state, elapsed: +f.elapsed.toFixed(3), attack: f.attack, chain: f.chain,
          buffered: f.buffered, hp: +f.health.hp.toFixed(1), hp0: +f.hp0.toFixed(1), hpDelta: +(f.hp0 - f.health.hp).toFixed(1), pos: r3(f.p), yaw: +f.root.rotation.y.toFixed(3),
          target: f.target ? this.fighters.indexOf(f.target) : -1, result: f.result, gap: Number.isFinite(f.gap) ? +f.gap.toFixed(3) : null,
          clearance: +f.clearance.toFixed(3), lunge: +f.lunge.toFixed(3), counterAt: f.counterAt ? +(f.counterAt - this.time).toFixed(3) : null,
          blockHits: f.blockHits, leanRad: +f.leanA.toFixed(3), physical: f.physical, pelvisAboveGround: pelvis,
          pelvisClamped: f.pelvisRel, lastLatency: f.lastLatency,
          contactTimes: f.player ? Object.fromEntries(Object.keys(ATTACKS).filter(id => f.marker[id]).map(id => [id, {
            contactS: +(f.marker[id].time / ATTACKS[id].rate).toFixed(3),
            reachM: +Math.hypot(f.marker[id].x, f.marker[id].z).toFixed(3),
            recoverHitS: +(duration(id) / ATTACKS[id].rate + END_HIT).toFixed(3),
            recoverWhiffS: +(duration(id) / ATTACKS[id].rate + END_WHIFF).toFixed(3) }])) : undefined,
        };
      }),
      history: this.history.slice(-16),
      // reviewer self-check: PASS needs ≥1 damage frame, no out-of-band damage, last player contact inside the band
      selfCheck: (() => {
        const pl = this.fighters.find(x => x.player), L = pl?.lastLatency;
        const S = this.stats, tgt = L && L.target >= 0 ? this.fighters[L.target] : null;
        const r = { damageFrames: S.damageFrames, outOfBandDamage: S.outOfBandDamage,
          playerSwings: S.playerSwings, playerHits: S.playerHits, playerWhiffs: S.playerWhiffs,
          playerDamageFrames: S.playerDamageFrames, playerDamage: S.playerDamage, playerGaps: S.playerGaps.slice(),
          lastGap: L ? L.gap : null, lastInBand: L ? L.inBand : null, lastOutcome: L ? L.outcome : null,
          lastLunge: L ? L.lunge : null, lastLungeMoved: L ? L.lungeMoved : null, lastReachFix: L ? L.reachFix : null,
          lastHitHpDelta: L ? L.hpDelta : null, targetHpDelta: tgt ? +(tgt.hp0 - tgt.health.hp).toFixed(1) : null,
          playerHpDelta: pl ? +(pl.hp0 - pl.health.hp).toFixed(1) : null };
        // PASS = the player actually hurt someone: ≥1 player damage frame, target hp dropped, nothing out of band
        r.pass = S.playerDamageFrames > 0 && S.outOfBandDamage === 0 && (r.targetHpDelta === null || r.targetHpDelta > 0)
          && (!L || L.inBand || L.outcome === 'dodge');
        return r;
      })(),
    };
  }

  step(dt) {
    if (dt <= 0) return;
    this.time += dt;
    this.contactsThisTick = 0;
    for (const f of this.fighters) {
      f.driven = false;
      if (!f.enabled) continue;
      const fdt = this.time < (f.stopUntil || 0) ? 0 : dt;   // duel hit-stop
      this.steer(f, fdt);
      this.advance(f, fdt);
      f.driven = !!f.knockback || f.state !== 'idle' && f.state !== 'dead' && (f.ai ? !!f.target || limited(f) : limited(f));
      if (f.driven && !f.actor.rag && !f.health.rag) {
        f.actor.motion?.combatPose(f.pose, f.poseTime);
        f.actor.motion?.update(fdt, f.speed, true);
        this.groundFall(f);
        if (f.leanOn) this.applyLean(f);
        this.onPose(f, fdt);
      } else f.actor.motion?.combatPose(null);
      if ((f.state === 'knockdown' || f.state === 'getup') && f.bones.hips) this.trackPelvis(f);
    }
    for (const f of this.fighters) this.resolve(f);
  }
}

export function startDuel(arena, nanxi, opponent, { opponentProfile = FIGHTERS.trained, random = arena.random } = {}) {
  const a = arena.add(nanxi, { profile: FIGHTERS.nanxi, faction: 'nanxi', nonlethal: true });
  const b = arena.add(opponent, { profile: opponentProfile, faction: 'opponent', nonlethal: true });
  if (!a || !b || !a.marker.jab || !b.marker.jab) {
    if (a) arena.remove(a);
    if (b) arena.remove(b);
    return null;
  }
  const duel = { a, b, winner: null, loser: null, random };
  a.duel = b.duel = duel;
  a.grudge = b; b.grudge = a;
  return duel;
}
