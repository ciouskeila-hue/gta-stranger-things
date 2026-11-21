// ===========================================================================
//  HAWKINS — cinema shell (letterbox, subtitles, fades, title cards)
//
//  Pure DOM. Lives here rather than game.js so the world file stays about the
//  world. Every element is fetched once and then toggled with classes, which
//  is what keeps a cutscene from reflowing the page on every line.
// ===========================================================================

const NARRATOR = 'narrator';

export class Cinema {
  constructor(root = document) {
    this.root = root;
    this.el = root.getElementById('cine');
    this.bars = [...root.querySelectorAll('#cine .bar')];
    this.dof = root.querySelector('#cine .dof');
    this.flashEl = root.getElementById('cineFlash');
    this.subEl = root.getElementById('subtitle');
    this.subName = root.getElementById('subName');
    this.subText = root.getElementById('subText');
    this.titleEl = root.getElementById('titleCard');
    this.tcCh = root.getElementById('tcCh');
    this.tcSc = root.getElementById('tcSc');
    this.tcPl = root.getElementById('tcPl');
    this.skipHint = root.getElementById('skipHint');
    this.chapters = root.getElementById('chapters');
    this.chapterList = root.getElementById('chapterList');
    this.promptEl = root.getElementById('prompt');
    this.questEl = root.getElementById('quest');
    this.questCh = root.getElementById('questCh');
    this.questObj = root.getElementById('questObj');
    this.questDist = root.getElementById('questDist');
    this.endEl = root.getElementById('endcard');
    this.endTitle = root.getElementById('endTitle');
    this.endText = root.getElementById('endText');
    this.endAgain = root.getElementById('endAgain');
    this.active = false;
    this._subTimer = 0;
    this._titleTimers = [];
    this._speakerColors = {};
  }

  setCharacterColors(map) { this._speakerColors = map; }

  on() {
    this.active = true;
    this.el.classList.add('on');
    document.body.classList.add('cinema');
  }

  off() {
    this.active = false;
    this.el.classList.remove('on');
    document.body.classList.remove('cinema');
    this.hideSubtitle();
    this.hideTitle();
    this.promptEl.classList.remove('on');
    this.questEl.classList.remove('on');
  }

  // The bars slide in a touch slower than the scene starts so a trigger does
  // not read as a hard GUI switch.
  showBars() { this.el.classList.add('on'); }
  hideBars() { this.el.classList.remove('on'); }

  subtitle(speakerName, color, text, { narr = false, hold = 0 } = {}) {
    this.subEl.classList.add('on');
    this.subEl.classList.toggle('narr', narr);
    this.subName.textContent = narr ? '' : speakerName;
    this.subName.style.color = color || '#f0d8a8';
    this.subText.textContent = text;
    clearTimeout(this._subTimer);
    if (hold > 0) this._subTimer = setTimeout(() => this.hideSubtitle(), hold * 1000);
  }

  hideSubtitle() {
    clearTimeout(this._subTimer);
    this.subEl.classList.remove('on');
  }

  fadeVeil(kind = 'white', dur = 0.5) {
    const el = this.flashEl;
    el.style.background = kind === 'white' ? '#f3eee4' : '#000';
    el.style.transition = `opacity ${dur}s`;
    el.classList.add('on');
    return new Promise(res => setTimeout(() => {
      el.classList.remove('on');
      res();
    }, Math.max(40, dur * 1000)));
  }

  // A chapter title card: fades in over the first shot, then out. Used for
  // both the chapter heading and each scene's place line.
  showTitle(chapterLine, sceneTitle, place, ms = 3400) {
    this._titleTimers.forEach(clearTimeout);
    this._titleTimers = [];
    this.tcCh.textContent = chapterLine || '';
    this.tcSc.textContent = sceneTitle || '';
    this.tcPl.textContent = place || '';
    this.titleEl.classList.add('on');
    this._titleTimers.push(setTimeout(() => this.titleEl.classList.remove('on'), ms));
  }

  hideTitle() {
    this._titleTimers.forEach(clearTimeout);
    this._titleTimers = [];
    this.titleEl.classList.remove('on');
  }

  prompt(text) {
    if (!text) { this.promptEl.classList.remove('on'); return; }
    this.promptEl.innerHTML = text;
    this.promptEl.classList.add('on');
  }

  setQuest(chapter, objective, distance) {
    if (!objective) { this.questEl.classList.remove('on'); return; }
    this.questCh.textContent = chapter || '';
    this.questObj.textContent = objective;
    this.questDist.textContent = distance || '';
    this.questEl.classList.add('on');
  }

  buildChapterMenu(chapters, progress, onPick) {
    this.chapterList.innerHTML = '';
    for (const ch of chapters) {
      const row = document.createElement('div');
      row.className = 'row' + (progress.completed.includes(ch.id) ? ' done' : '');
      row.innerHTML = `<div class="num">第 ${ch.num} 章</div><div class="ttl">${ch.title}</div>`
        + `<div class="meta">${ch.scenes.length} 场${progress.completed.includes(ch.id) ? ' · 已完成' : ''}</div>`;
      row.addEventListener('click', () => onPick(ch));
      this.chapterList.appendChild(row);
    }
  }

  openChapters() { this.chapters.classList.add('on'); }
  closeChapters() { this.chapters.classList.remove('on'); }

  showEnd(title, text, onAgain) {
    this.endTitle.textContent = title || '故事到此结束';
    this.endText.textContent = text || '';
    this.endEl.classList.add('on');
    this.endAgain.onclick = () => { this.endEl.classList.remove('on'); onAgain?.(); };
  }
}