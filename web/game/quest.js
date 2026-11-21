// ===========================================================================
//  HAWKINS — quest machine and save
//
//  The main line is a list of scenes played in order. A scene is either:
//    * trigger — walk into its field, or talk to its NPC (E)
//    * chain   — starts automatically when the previous outcome asks for it
//    * auto    — plays on boot / chapter start
//
//  After the cutscene, the outcome issues an objective:
//    reach  → walk into the NEXT scene's field (which advances the line)
//    talk   → press E near the next scene's field
//    fight  → clear the spawned enemies, then the next scene chains
//
//  Progress is {chapter, scene, completed[], seen[]}. `seen` guards against
//  re-triggering a scene that has just finished while the player is still
//  standing in its field; it resets when the scene is replayed from the menu.
// ===========================================================================

const SAVE_KEY = 'hawkins.season1.save.v1';

export class Quest {
  constructor(story, opts = {}) {
    this.story = story;
    this.chapters = story.chapters;
    this.flat = [];
    for (const ch of this.chapters) {
      for (const sc of ch.scenes) this.flat.push({ ch, sc });
    }
    this.onObjective = opts.onObjective || (() => {});
    this.onTrigger = opts.onTrigger || (() => {});
    this.onChapter = opts.onChapter || (() => {});
    this.log = opts.log || (() => {});
    this.progress = this.load() || {
      chapter: 'ch1', scene: 'c1_call', completed: [], seen: [], started: false,
    };
  }

  load() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      const p = JSON.parse(raw);
      if (!p || !p.scene) return null;
      return p;
    } catch { return null; }
  }

  save() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(this.progress)); } catch { /* private mode */ }
  }

  reset() {
    this.progress = { chapter: 'ch1', scene: 'c1_call', completed: [], seen: [], started: false };
    this.save();
  }

  get current() {
    const idx = this.flat.findIndex(x => x.sc.id === this.progress.scene);
    return idx >= 0 ? this.flat[idx] : this.flat[0];
  }

  get currentChapter() {
    return this.chapters.find(c => c.id === this.progress.chapter) || this.chapters[0];
  }

  indexOf(sceneId) { return this.flat.findIndex(x => x.sc.id === sceneId); }

  nextOf(sceneId) {
    const i = this.indexOf(sceneId);
    return i >= 0 && i + 1 < this.flat.length ? this.flat[i + 1] : null;
  }

  isSeen(id) { return this.progress.seen.includes(id); }
  markSeen(id) { if (!this.isSeen(id)) this.progress.seen.push(id); this.save(); }
  markComplete(id) {
    if (!this.progress.completed.includes(id)) this.progress.completed.push(id);
    this.save();
  }

  // Chapter replay: jump to the chapter's first scene and clear that scene's
  // "already played" flag so its trigger fires again.
  startChapter(chapterId) {
    const ch = this.chapters.find(c => c.id === chapterId);
    if (!ch) return null;
    this.progress.chapter = ch.id;
    this.progress.scene = ch.scenes[0].id;
    this.progress.seen = this.progress.seen.filter(id => !ch.scenes.some(s => s.id === id));
    this.progress.started = true;
    this.save();
    return ch.scenes[0];
  }

  // Advance to the scene named by the outcome. Returns the new flat entry.
  advanceTo(sceneId, opts = {}) {
    const i = this.indexOf(sceneId);
    if (i < 0) {
      this.progress.scene = sceneId;
      this.save();
      return null;
    }
    const e = this.flat[i];
    this.progress.scene = sceneId;
    this.progress.chapter = e.ch.id;
    if (opts.chapterOpen) this.progress.seen = this.progress.seen.filter(x => x !== sceneId);
    this.save();
    return e;
  }

  completedChapters() {
    return this.chapters.filter(ch => ch.scenes.every(s => this.progress.completed.includes(s.id))).map(c => c.id);
  }

  saveId() { return SAVE_KEY; }
}