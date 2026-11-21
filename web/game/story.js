// ===========================================================================
//  HAWKINS — story integration
//
//  Glue between game.js and the story kit. game.js knows the world, the rig
//  factory, the scans and the frame loop; this file knows the plot. The
//  public surface is deliberately small:
//
//    await createStory(ctx)        -> controller
//    story.update(dt)              -> called once per frame, before render
//    story.interact()              -> called on E
//    story.openMenu()/closeMenu()  -> chapter select
//    story.currentObjective()      -> {chapter, text, scene, field}
//    story.isCinematic()           -> true while a cutscene owns the camera
//
//  Scene flow:
//
//    playScene()  fade -> stage/cast -> cutscene -> outcome
//    outcome 'reach'  -> progress advances; the next scene waits for the
//                        player to walk into its field
//    outcome 'talk'   -> same, with an E prompt near the field
//    outcome 'fight'  -> the next scene's field spawns enemies first; the
//                        scene plays when the field is cleared
//    scene.chain      -> play immediately, no walking
//    scene.auto       -> play on boot / chapter start
//
//  The cutscene itself is shot on an isolated stage several km from the city,
//  so the world player never moves and never gets stuck in a facade.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { SceneRunner } from './runner.js';
import { Quest } from './quest.js';
import { Cinema } from './cinema.js';
import { makeRigAdapter } from './storykit.js';
import { Performer } from './perf.js';

export async function createStory(ctx) {
  const [story, stages] = await Promise.all([
    fetch('./data/story.zh.json').then(r => r.json()),
    fetch('./data/stages.json').then(r => r.json()),
  ]);
  return new StoryController(story, stages, ctx);
}

class StoryController {
  constructor(story, stages, ctx) {
    this.story = story;
    this.stages = stages;
    this.ctx = ctx;
    this.cinema = new Cinema(document);
    this.characters = story.characters;
    this.log = ctx.log || (() => {});
    this.audioEnabled = false;         // audio paths stay empty for now

    this.quest = new Quest(story, { log: this.log });
    this.stageCache = new Map();
    this.activeStage = null;
    this.fighting = null;
    this.awaiting = null;              // {sc} of the next scene
    this.awaiting_scene = null;
    this.pendingAuto = false;
    this.menuOpen = false;
    this.started = false;

    this.runner = new SceneRunner({
      camera: ctx.camera,
      renderer: ctx.renderer,
      cinema: this.cinema,
      characters: this.characters,
      log: this.log,
      acquireStage: (scene) => this.acquireStage(scene),
      releaseCamera: () => ctx.releaseCamera?.(),
    });

    this.cinema.buildChapterMenu(story.chapters,
      { completed: this.quest.completedChapters() },
      ch => this.replayChapter(ch.id));
    document.getElementById('chapterClose')?.addEventListener('click', () => this.closeMenu());

    const p = this.quest.progress;
    this.log(`剧情：第 ${this.quest.current.ch.num} 章 · ${this.quest.current.sc.title}（已完成 ${p.completed.length} 场）`);
    this.refreshHUD();
    window.__story = this;
  }

  // Called by the world once the player is in control.
  start() {
    this.started = true;
    const cur = this.quest.current.sc;
    if (cur.auto && !this.quest.isSeen(cur.id)) this.pendingAuto = true;
  }

  // ---- stage reuse --------------------------------------------------------
  acquireStage(scene) {
    let s = this.stageCache.get(scene.id);
    if (!s) {
      s = this.ctx.buildStage(scene, {
        stages: this.stages,
        makeBody: (stage, cast, sc) => this.makeBody(stage, cast, sc),
        log: this.log,
      });
      this.stageCache.set(scene.id, s);
      if (this.stageCache.size > 3) {
        const first = [...this.stageCache.keys()].find(k => k !== scene.id);
        if (first) { this.stageCache.get(first).dispose(); this.stageCache.delete(first); }
      }
    }
    s.group.visible = true;
    this.activeStage = s;
    return s;
  }

  // Build one body for a cast entry. The world's factory clones a scan when it
  // has one (real jaw, real face) or builds the procedural rig plus a mouth.
  makeBody(stage, cast, scene) {
    const a = this.ctx.makeBody({ cast, scene });
    const adapter = makeRigAdapter(a.bones, a.root, {});
    const perf = new Performer(a, adapter, { name: cast.id, radio: !!cast.radio });
    a.perf = perf;
    a.id = cast.id;
    a.faceId = cast.face;
    a.name = this.characters[cast.id]?.name || cast.id;
    return a;
  }

  // ---- per frame ----------------------------------------------------------
  update(dt) {
    if (this.runner.isActive) { this.runner.update(dt); return; }
    if (!this.started) return;
    if (this.menuOpen) return;
    const p = this.ctx.getPlayerPos();

    // 1. auto triggers
    if (this.pendingAuto) {
      this.pendingAuto = false;
      this.playScene(this.quest.current.sc);
      return;
    }

    // 2. current scene's own field (the very first reachable beat)
    const cur = this.quest.current.sc;
    if (!this.quest.isSeen(cur.id) && cur.field && !cur.auto) {
      const d = Math.hypot(p.x - cur.field.x, p.z - cur.field.z);
      if (d < (cur.field.radius || 7.5)) { this.playScene(cur); return; }
    }

    // 3. the next scene's field, opened by the last outcome
    if (this.awaiting && !this.quest.isSeen(this.awaiting.sc.id)) {
      const f = this.awaiting.sc.field;
      if (f) {
        const d = Math.hypot(p.x - f.x, p.z - f.z);
        if (d < (f.radius || 7.5)) {
          const sc = this.awaiting.sc;
          this.awaiting = null;
          if (this.fighting) return;          // the fight gate owns this field
          this.playScene(sc);
          return;
        }
      }
    }

    // 4. fight gate
    if (this.fighting) {
      this.fighting.t += dt;
      if (this.ctx.getFightState(this.fighting).done) {
        const target = this.awaiting_scene;
        this.fighting = null;
        this.log('敌人已清除');
        if (target) this.playScene(target);
        return;
      }
    }

    // 5. distance readout on the tracker
    const obj = this.currentObjective();
    if (obj && obj.field) {
      const d = Math.hypot(p.x - obj.field.x, p.z - obj.field.z);
      this.cinema.setQuest(obj.chapter, obj.text, d > 8 ? `距离 ${Math.round(d)} 米` : '就在附近');
    }
  }

  // ---- play ---------------------------------------------------------------
  async playScene(sc) {
    if (this.runner.isActive) return;
    const ch = this.quest.chapters.find(c => c.scenes.includes(sc));
    if (!ch) return;
    this.quest.progress.scene = sc.id;
    this.quest.progress.chapter = ch.id;
    this.quest.save();

    this.ctx.setCinematic(true);
    this.cinema.setQuest(null);
    this.ctx.showPrompt?.(null);

    // The stage is kilometres from the city: move the camera (not the player)
    // onto the set for the duration of the scene.
    const stage = this.ctx.buildStage ? null : null; void stage;
    await this.cinema.fadeVeil('black', 0.4);
    const entry = { ch, sc };
    const done = this.runner.play(entry);
    // The runner's own stage is built by acquireStage inside play(); the world
    // camera is snapped by the director on the first frame.
    await done;

    this.quest.markComplete(sc.id);
    this.quest.markSeen(sc.id);
    const out = sc.outcome || {};
    if (out.ending) { this.finishGame(); return; }

    this.ctx.setCinematic(false);
    this.applyOutcome(sc, out);
    this.refreshHUD();
    if (out.objective) this.log(`任务：${out.objective.text}`);
  }

  applyOutcome(sc, out) {
    if (!out.next) { this.awaiting = null; this.awaiting_scene = null; return; }
    const target = this.quest.nextOf(sc.id);
    if (!target) { this.awaiting = null; this.awaiting_scene = null; return; }
    this.quest.advanceTo(out.next, { chapterOpen: true });
    this.awaiting = { sc: target.sc };
    this.awaiting_scene = target.sc;

    if (out.objective?.kind === 'fight') this.startFight(out.objective, target.sc);
    else if (target.sc.chain || target.sc.auto) this.pendingAuto = true;
  }

  startFight(objective, nextScene) {
    const field = nextScene?.field;
    if (!field) return;
    this.fighting = {
      t: 0, field, enemies: objective.enemies || [],
      boss: (objective.enemies || []).find(e => e.boss) || null,
      id: 'fight-' + (nextScene?.id || 'x'),
    };
    this.ctx.spawnFight(this.fighting);
    this.log(`敌人出现：${this.fighting.enemies.length} 名`);
  }

  finishGame() {
    const sc = this.quest.current.sc;
    this.quest.markSeen(sc.id);
    this.quest.save();
    this.ctx.setCinematic(true);
    this.cinema.showEnd(sc.outcome.endText, sc.outcome.endSub, () => {
      this.quest.reset();
      this.closeMenu();
      this.ctx.reload?.();
    });
    this.log('《怪奇物语》第一季 · 完');
  }

  replayChapter(chapterId) {
    this.closeMenu();
    const first = this.quest.startChapter(chapterId);
    if (!first) return;
    this.fighting = null;
    this.awaiting = null;
    this.awaiting_scene = null;
    this.pendingAuto = false;
    this.refreshHUD();
    this.log(`重玩：第 ${this.quest.current.ch.num} 章 · ${this.quest.current.ch.title}`);
    this.playScene(first);
  }

  // ---- interaction --------------------------------------------------------
  promptTarget() {
    if (this.fighting || this.runner.isActive) return null;
    const sc = this.awaiting_scene || this.quest.current.sc;
    if (!sc || !sc.field || this.quest.isSeen(sc.id)) return null;
    return sc;
  }

  interact() {
    const sc = this.promptTarget();
    if (!sc) return false;
    const p = this.ctx.getPlayerPos();
    const d = Math.hypot(p.x - sc.field.x, p.z - sc.field.z);
    if (d > 4.5) return false;
    this.awaiting = null;
    this.playScene(sc);
    return true;
  }

  // The HUD asks once per frame whether E should prompt.
  prompt() {
    const sc = this.promptTarget();
    if (!sc) return null;
    const p = this.ctx.getPlayerPos();
    if (Math.hypot(p.x - sc.field.x, p.z - sc.field.z) > 4.5) return null;
    return `与${this.characters[sc.cast?.[1]?.id]?.name || '目标'}交谈`;
  }

  // ---- HUD ----------------------------------------------------------------
  currentObjective() {
    if (this.runner.isActive) return null;
    const ch = this.quest.current.ch;
    const sc = this.awaiting_scene || this.quest.current.sc;
    const obj = this.quest.current.sc.outcome?.objective
      || this.story.chapters.flatMap(c => c.scenes).find(s => s.id === sc?.id)?.outcome?.objective;
    let text = null;
    if (this.fighting) {
      text = `${obj?.text || '清除敌人'}（剩余 ${this.ctx.fightRemaining(this.fighting)} 名）`;
    } else if (this.pendingAuto) {
      text = '剧情即将开始…';
    } else if (sc && !this.quest.isSeen(sc.id)) {
      text = obj?.text || `前往：${sc.title}`;
    }
    return { chapter: `第 ${ch.num} 章 · ${ch.title}`, text, field: sc?.field, scene: sc, ch };
  }

  refreshHUD() {
    const o = this.currentObjective();
    if (!o || !o.text) this.cinema.setQuest(null);
    else this.cinema.setQuest(o.chapter, o.text, '');
  }

  isCinematic() { return this.runner.isActive; }

  // ---- menu ---------------------------------------------------------------
  openMenu() {
    this.menuOpen = true;
    this.cinema.buildChapterMenu(this.story.chapters,
      { completed: this.quest.completedChapters() },
      ch => this.replayChapter(ch.id));
    this.cinema.openChapters();
    if (document.pointerLockElement) document.exitPointerLock();
  }

  closeMenu() {
    this.menuOpen = false;
    this.cinema.closeChapters();
  }
}