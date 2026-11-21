// ===========================================================================
//  HAWKINS — scene runner
//
//  Plays one story scene end-to-end:
//
//    0  fade to black, teleport the "player camera" to the scene field, build
//       the stage + cast (cached per scene id), park the world actors
//    1  bars in, establishing shot, chapter / place card
//    2  per-line: new shot when the speaker changes (with an occasional
//       dissolve), subtitle in Chinese, performance start on the speaker,
//       listener reaction on emotive lines
//    3  hold the last shot for a beat, bars out, objective handed back to the
//       quest machine, world actors restored
//
//  ESC skips: jumping to the end of the current line, then the end of the
//  scene, so a skip never strands the quest. A second ESC exits immediately.
// ===========================================================================
import * as THREE from 'three';
import { Director, SHOT_ROTATION } from './director.js';
import { Performer, buildSpeechTrack } from './perf.js';
import { headPoint } from './storykit.js';

const CHINESE_NUMS = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];

export class SceneRunner {
  constructor(ctx) {
    this.ctx = ctx;                    // { scene, camera, renderer, cinema, log, audio?, characters, stageCache, makePerformer }
    this.director = new Director(ctx.camera, { shake: 1 });
    this.active = false;
    this.scene = null;
    this.entry = null;
    this.stage = null;
    this.perfs = [];
    this.lineIdx = -1;
    this.lineT = 0;
    this.lineDur = 0;
    this.track = null;
    this.waitT = 0;
    this.skipArmed = false;
    this.onDone = null;
    this.shotCount = 0;
    this.beat = 0;
    this._headA = new THREE.Vector3();
    this._headB = new THREE.Vector3();
    this._focus = new THREE.Vector3();
    this._esc = (e) => { if (e.code === 'Escape') this.skip(); };
  }

  get isActive() { return this.active; }

  // Start a scene. `entry` is {ch, sc}. Returns a promise resolved when the
  // scene has finished (naturally or skipped).
  play(entry) {
    this.entry = entry;
    this.scene = entry.sc;
    this.active = true;
    this.finished = false;
    this.lineIdx = -1;
    this.beat = 0;
    this.shotCount = 0;
    this.skipArmed = false;
    this._prevSpeaker = null;
    window.addEventListener('keydown', this._esc);

    const done = new Promise(res => { this._resolve = res; });

    this.ctx.cinema.on();
    this.ctx.cinema.showBars();
    document.body.classList.add('cinema');
    this.ctx.cinema.setCharacterColors(
      Object.fromEntries(Object.entries(this.ctx.characters).map(([k, v]) => [k, v.color])));

    const chNum = CHINESE_NUMS[entry.ch.num] || entry.ch.num;
    this.ctx.cinema.showTitle(`第 ${chNum} 章 · ${entry.ch.title}`, this.scene.title, this.scene.place, 3200);

    // Build (or reuse) the stage and cast.
    this.stage = this.ctx.acquireStage(this.scene);
    this.perfs = [...this.stage.actors.values()].map(a => a.perf);
    this.director.begin();
    this.director.stageMood = this.scene.stage?.mood || 'day';
    this.director.onCut = () => { this.shotCount++; };

    // Establishing shot, held while the title card is up.
    this.placeShot('wide', 3.4, { dissolve: true, side: 1 });

    this.waitT = 0;
    this.phase = 'open';
    // The runner is advanced by the game's own frame loop via update(dt).
    return done;
  }

  // ---- shot selection -----------------------------------------------------
  shotCast(speakerId) {
    const list = [];
    const sp = this.stage.actors.get(speakerId);
    const other = [...this.stage.actors.values()].find(a => a !== sp);
    if (sp) list.push(sp);
    if (other) list.push(other);
    // a third body (the group) sits behind for the two-shot depth
    for (const a of this.stage.actors.values()) {
      if (!list.includes(a) && list.length < 3) list.push(a);
    }
    return list;
  }

  placeShot(type, dur, opts = {}) {
    const sp = this.perfs.find(p => p.speaking && p.visible !== false) || this.perfs[0];
    const speakerId = sp ? [...this.stage.actors.entries()].find(([, a]) => a.perf === sp)?.[0] : null;
    const cast = this.shotCast(speakerId);
    const focus = this.stageFocus(cast);
    const origin = this.stage.group.position;
    const view = cast.map(a => ({
      id: a.id,
      pos: a.root.position.clone().add(origin),
      head: headPoint(a, new THREE.Vector3()).add(origin),
    }));
    this.director.playShot(view, focus, {
      type, dur,
      side: opts.side ?? (this.shotCount % 2 === 0 ? 1 : -1),
      dissolve: opts.dissolve ?? false,
    });
  }

  stageFocus(cast) {
    const f = new THREE.Vector3();
    if (!cast.length) return f;
    const o = this.stage.group.position;
    for (const a of cast) f.x += a.root.position.x + o.x, f.z += a.root.position.z + o.z;
    f.x /= cast.length; f.z /= cast.length;
    f.y = o.y + 1.35;
    return f;
  }

  // ---- line handling ------------------------------------------------------
  beginLine(i) {
    const line = this.scene.lines[i];
    this.lineIdx = i;
    this.lineT = 0;
    this.track = buildSpeechTrack(line.text);
    this.lineDur = this.track.duration;
    this.speakingId = line.speaker;

    // every performer stops talking, then the speaker starts
    for (const [id, a] of this.stage.actors) {
      if (id === line.speaker) a.perf.startLine(line, this.track);
      else if (a.perf.speaking) a.perf.stopLine();
    }

    // listeners react to strong lines
    const strong = /！|!|不|快|跑|危险|救命|小心/.test(line.text);
    if (strong) {
      for (const [id, a] of this.stage.actors) {
        if (id !== line.speaker) a.perf.react(/！|!/.test(line.text) ? 'startle' : 'nod');
      }
    } else if (i % 2 === 0) {
      for (const [id, a] of this.stage.actors) if (id !== line.speaker) a.perf.react('nod');
    }

    // Chinese subtitle with the speaker's name; narrator gets italics, no name
    const who = this.ctx.characters[line.speaker];
    const isNarr = line.speaker === 'narrator' || line.speaker === 'narr';
    this.ctx.cinema.subtitle(who?.name || '', who?.color, line.text, { narr: isNarr });

    // camera: a new setup per speaker change, rotating through the vocabulary
    const prevSpeaker = this._prevSpeaker;
    this._prevSpeaker = line.speaker;
    const type = this.chooseShotType(i, line);
    const dissolve = i > 0 && (i % 5 === 2) && prevSpeaker !== line.speaker;
    this.placeShot(type, Math.min(this.lineDur + 0.35, 6.5), { dissolve, side: i % 2 ? -1 : 1 });
  }

  chooseShotType(i, line) {
    if (i === 0) return 'ots';
    // rotate, but prefer close-ups on emotional lines and two-shots for retorts
    const emotional = /！|!|对不起|谢谢|再见|别|求/.test(line.text);
    if (emotional && this.director.lastShotType !== 'close') return 'close';
    const rot = SHOT_ROTATION;
    let t = rot[i % rot.length];
    if (t === this.director.lastShotType) t = rot[(i + 3) % rot.length];
    return t;
  }

  finishLine() {
    this.ctx.cinema.hideSubtitle();
    if (this.lineIdx + 1 >= this.scene.lines.length) this.finishScene();
    else {
      this.waitT = 0;
      this.phase = 'gap';
    }
  }

  finishScene() {
    if (!this.active) return;
    // hold the final image, drop the bars, then hand back
    this.phase = 'close';
    this.waitT = 0;
    this.ctx.cinema.hideSubtitle();
    for (const a of this.perfs) a.stopLine();
  }

  skip() {
    if (!this.active) return;
    if (!this.skipArmed) {
      // first ESC: finish the current line, keep the scene rolling
      this.skipArmed = true;
      this.ctx.log('跳过当前台词（再按 ESC 跳过整场）');
      if (this.phase === 'line') this.lineT = 1e9;
      return;
    }
    // second ESC or ESC during a gap: end the scene now
    this.lineIdx = this.scene.lines.length - 1;
    this.finishScene();
  }

  finish() {
    if (!this.active) return;
    this.active = false;
    window.removeEventListener('keydown', this._esc);
    this.director.end();
    this.ctx.cinema.off();
    this.ctx.cinema.hideSubtitle();
    this.ctx.releaseCamera();
    this.stage.group.visible = false;
    document.body.classList.remove('cinema');
    this._resolve?.(this.scene);
  }

  update(dt) {
    if (!this.active) return;
    const d = this.director;

    // performers always tick, so listeners keep breathing during gaps
    for (const p of this.perfs) p.update(dt);

    if (this.phase === 'open') {
      d.update(dt);
      this.waitT += dt;
      if (this.waitT > 2.6) {
        this.phase = 'line';
        this.beginLine(0);
      }
      return;
    }

    if (this.phase === 'line') {
      const alive = d.update(dt);
      this.lineT += dt;
      // The performer runs its own line clock (it owns the mouth), but the
      // subtitle and the shot must not drift past it: clamp the scene clock to
      // the line's duration so a slow frame cannot leave text on screen after
      // the performance has stopped.
      if (this.speakingId) {
        const a = this.stage.actors.get(this.speakingId);
        if (a && a.perf.lineT > this.lineDur) this.lineT = this.lineDur;
      }
      if (!alive) {
        // the shot ran out before the line: cut rather than freeze
        this.placeShot(this.chooseShotType(this.lineIdx + 1, this.scene.lines[this.lineIdx]), 4.2,
          { side: this.lineIdx % 2 ? 1 : -1 });
      }
      if (this.lineT >= this.lineDur) this.finishLine();
      return;
    }

    if (this.phase === 'gap') {
      d.update(dt);
      this.waitT += dt;
      if (this.waitT > 0.42) {
        this.phase = 'line';
        this.beginLine(this.lineIdx + 1);
      }
      return;
    }

    if (this.phase === 'close') {
      d.update(dt);
      this.waitT += dt;
      if (this.waitT > 1.35) {
        this.ctx.cinema.hideBars();
        this.phase = 'out';
        this.waitT = 0;
      }
      return;
    }

    if (this.phase === 'out') {
      d.update(dt);
      this.waitT += dt;
      if (this.waitT > 0.55) this.finish();
    }
  }
}