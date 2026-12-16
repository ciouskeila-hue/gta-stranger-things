// voice-over.js — Fish Audio 生成的中文配音（人名英文、其余中文）。
//   清单 act1.lines.json / prologue.lines.json 里 zh 是游戏原始台词（含中文人名），voice_file 是对应 mp3。
//   say() 用原始台词来匹配，所以这里按 zh 建索引；cfg.voice 返回音频时长给 levelkit 同步字幕。
// R2 载入性能：
//   · 清单按幕懒取：preloadVoice('act1') 只取第一章清单；不带参数（prologue.js 的老调用）= act1 先取，空闲后再取 prologue。
//     台词没收录且还有清单没取时按需补取（这一句来不及，字幕按字数兜底）。
//   · mp3 不再在模块加载时整批 new Audio(preload=metadata)（原来 101 个文件在开机时同时发请求）：时长本来就在清单的 voice_sec 里。
//     改成关卡开场预热头一两句（primeVoice，levelkit 按 cfg.voicePrime 调），每播一句顺手预取后面 PREFETCH 句。
const BASE = new URL('./assets/voice/', import.meta.url).href;
const MANIFEST = { act1: 'act1.lines.json', prologue: 'prologue.lines.json' };
const ORDER = ['act1', 'prologue'];   // 优先级：第一章先
const PREFETCH = 3;                    // 每播一句，预取清单里后面几句
const byText = new Map();
const lists = {};                      // scope → 有配音的行（清单顺序，用来往后预取）
const scopes = new Map();              // scope → 取清单的 Promise
const done = new Set();                // 取完（成功或失败）的 scope
const cache = new Map();
const stat = { mp3: 0 };               // 实际建了 Audio（发了请求）的 mp3 个数
let enabled = true;
let current = null;   // 正在播的那一句，同一时间只留一路人声
let currentLine = null;   // { el, url, who, text, sec }：给 talk-gesture.js 分析音频（手势 / 点头 / 眼神跟着声音走）
// 起播 / 停播通知（hero-motion 订阅：开放世界主角有配音的台词，音频手势跟上）；订阅者抛错不影响播放
const subs = new Set();
function emit(ev) { for (const cb of [...subs]) { try { cb(ev); } catch (e) {} } }
// onVoice(cb)：cb({ type: 'start', who, text, url, el, sec }) / cb({ type: 'stop' })；返回退订函数
export function onVoice(cb) {
  if (typeof cb !== 'function') return () => {};
  subs.add(cb);
  return () => { subs.delete(cb); };
}

function ingest(scope, data) {
  const arr = [];
  for (const l of data.lines || []) {
    if (!l.voice_file || !l.zh) continue;
    l._scope = scope; l._i = arr.length; arr.push(l);
    if (!byText.has(l.zh)) byText.set(l.zh, l);
  }
  lists[scope] = arr;
}
// 某份清单缺失不影响另一份
function loadScope(scope) {
  if (!MANIFEST[scope]) return Promise.resolve();
  if (!scopes.has(scope)) scopes.set(scope, fetch(BASE + MANIFEST[scope]).then(r => r.json()).then(d => ingest(scope, d)).catch(() => {}).then(() => { done.add(scope); }));
  return scopes.get(scope);
}
const idle = () => new Promise(r => (typeof requestIdleCallback === 'function' ? requestIdleCallback(() => r(), { timeout: 2500 }) : setTimeout(r, 300)));
let all = null;
function loadAll() { return all || (all = loadScope(ORDER[0]).then(idle).then(() => Promise.all(ORDER.map(loadScope)))); }

function audioFor(line, preload) {
  let a = cache.get(line.voice_file);
  if (!a) { a = new Audio(); a.preload = preload; a.src = BASE + line.voice_file; cache.set(line.voice_file, a); stat.mp3++; }
  else if (preload === 'auto' && a.preload !== 'auto') a.preload = 'auto';
  return a;
}
// 这一句 + 清单里后面 n 句：preload=auto（文件都在 16–144 KB，整段缓冲）
function warm(line, n) {
  const arr = lists[line._scope] || [line];
  const i0 = line._i || 0;
  for (let i = i0; i < Math.min(arr.length, i0 + 1 + n); i++) audioFor(arr[i], 'auto');
}
const find = text => byText.get(text) || byText.get(String(text || '').trim());

// 停掉正在播的配音（跳过过场 / 重开检查点时用）
export function stopVoice() {
  if (current) { try { current.pause(); current.currentTime = 0; } catch (e) {} current = null; }
  emit({ type: 'stop' });
}

// 供外部开关（设置里可关配音）
export function setVoiceEnabled(v) {
  enabled = !!v;
  if (!enabled) for (const a of cache.values()) { try { a.pause(); } catch (e) {} }
  if (!enabled) emit({ type: 'stop' });
}
// 不带参数：已经点名要取的清单都取完了（和原来“两份都取完”同义）；带 scope：那一份取完了
export function isVoiceReady(scope) { return scope ? done.has(scope) : (scopes.size > 0 && [...scopes.keys()].every(s => done.has(s))); }
// 刚开始播的这一句（text 对得上才给）：levelkit 把它交给说话人的 talkGesture
export function lastVoice(text) { return currentLine && current === currentLine.el && (text == null || currentLine.text === text) ? currentLine : null; }
export function preloadVoice(scope) { return scope ? loadScope(scope) : loadAll(); }
// 关卡开场预热：等已点名的清单到了，把给定台词（和后面 n 句）的 mp3 先缓冲上；对不上的台词（改过还没重配）直接跳过
export function primeVoice(texts, n = 1) {
  const list = (Array.isArray(texts) ? texts : [texts]).filter(Boolean);
  if (!list.length) return Promise.resolve();
  const wait = scopes.size ? Promise.all([...scopes.values()]) : loadAll();
  return wait.then(() => { for (const t of list) { const l = find(t); if (l) warm(l, n); } });
}
// 载入呈现用：清单取了几份 / 一共几份、发出去的 mp3 请求数
export function voiceStatus() { return { loaded: done.size, requested: scopes.size, total: ORDER.length, mp3: stat.mp3 }; }

// 返回本句的配音时长（秒）；没有对应音频 / 被禁用时返回 0，交给 levelkit 用字幕时长兜底
export function playVoice(who, text) {
  if (!enabled) return 0;
  const line = find(text);
  if (!line) { if (scopes.size < ORDER.length) loadAll(); return 0; }   // 按需：可能在还没取的那份清单里，补取（这一句来不及）
  // 清单里的精确时长：首次播放时 Audio.duration 还没取到，用它兜底
  const sec = (line.voice_sec > 0) ? line.voice_sec : 0;
  const a = audioFor(line, 'auto');
  try {
    if (current && current !== a) current.pause();
    a.pause();
    a.currentTime = 0;
    current = a;
    currentLine = { el: a, url: BASE + line.voice_file, who, text, sec };
    const p = a.play();
    if (p && p.catch) p.catch(() => { if (document.getElementById('vo-unlock')) return; const d = document.createElement('div'); d.id = 'vo-unlock'; d.textContent = '点一下页面开启配音'; d.style.cssText = 'position:fixed;left:50%;top:12px;transform:translateX(-50%);padding:6px 14px;background:#000a;color:#fff;font:14px sans-serif;z-index:99999;pointer-events:none'; document.body.appendChild(d); const off = () => { d.remove(); removeEventListener('pointerdown', off, true); removeEventListener('keydown', off, true); }; addEventListener('pointerdown', off, true); addEventListener('keydown', off, true); });   // 浏览器拦自动播放：提示点一下页面
  } catch (e) {}
  warm(line, PREFETCH);   // 下几句先缓冲上
  const audioDur = (a.duration && isFinite(a.duration) && a.duration > 0) ? a.duration : sec;
  const ret = audioDur ? audioDur + 0.12 : 0;
  // 起播通知（同步，currentLine 设好之后）；返回值不变
  if (currentLine && currentLine.el === a && current === a) emit({ type: 'start', who, text, url: currentLine.url, el: a, sec: ret });
  return ret;
}
