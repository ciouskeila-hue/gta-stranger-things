// voice-over.js — Fish Audio 生成的中文配音（人名英文、其余中文）。
//   清单 act1.lines.json 里 zh 是游戏原始台词（含中文人名），voice_file 是对应 mp3。
//   say() 用原始台词来匹配，所以这里按 zh 建索引；cfg.voice 返回音频时长给 levelkit 同步字幕。
const BASE = new URL('./assets/voice/', import.meta.url).href;
const byText = new Map();
const cache = new Map();
let enabled = true;
let ready = false;
let current = null;   // 正在播的那一句，同一时间只留一路人声

// 模块加载即开始取清单，第一句台词到来前一般已就绪
function ingest(data) {
  for (const l of data.lines || []) if (l.voice_file && l.zh && !byText.has(l.zh)) byText.set(l.zh, l);
  // 预取元数据，好让首次播放就知道时长
  for (const l of data.lines || []) {
    if (!l.voice_file || cache.has(l.voice_file)) continue;
    const a = new Audio(BASE + l.voice_file);
    a.preload = 'metadata';
    cache.set(l.voice_file, a);
  }
}
// 两份清单（第一章 + 序章），某份缺失不影响另一份
const loading = Promise.all(['act1.lines.json', 'prologue.lines.json'].map(f =>
  fetch(BASE + f).then(r => r.json()).then(ingest).catch(() => {})
)).then(() => { ready = true; });

// 停掉正在播的配音（跳过过场 / 重开检查点时用）
export function stopVoice() {
  if (current) { try { current.pause(); current.currentTime = 0; } catch (e) {} current = null; }
}

// 供外部开关（设置里可关配音）
export function setVoiceEnabled(v) {
  enabled = !!v;
  if (!enabled) for (const a of cache.values()) { try { a.pause(); } catch (e) {} }
}
export function isVoiceReady() { return ready; }
export function preloadVoice() { return loading; }

// 返回本句的配音时长（秒）；没有对应音频 / 被禁用时返回 0，交给 levelkit 用字幕时长兜底
export function playVoice(who, text) {
  if (!enabled || !ready) return 0;
  const line = byText.get(text) || byText.get(String(text || '').trim());
  if (!line || !line.voice_file) return 0;
  // 清单里的精确时长：首次播放时 Audio.duration 还没取到，用它兜底
  const sec = (line.voice_sec > 0) ? line.voice_sec : 0;
  let a = cache.get(line.voice_file);
  if (!a) { a = new Audio(BASE + line.voice_file); cache.set(line.voice_file, a); }
  try {
    if (current && current !== a) current.pause();
    a.pause();
    a.currentTime = 0;
    current = a;
    const p = a.play();
    if (p && p.catch) p.catch(() => { if (document.getElementById('vo-unlock')) return; const d = document.createElement('div'); d.id = 'vo-unlock'; d.textContent = '点一下页面开启配音'; d.style.cssText = 'position:fixed;left:50%;top:12px;transform:translateX(-50%);padding:6px 14px;background:#000a;color:#fff;font:14px sans-serif;z-index:99999;pointer-events:none'; document.body.appendChild(d); const off = () => { d.remove(); removeEventListener('pointerdown', off, true); removeEventListener('keydown', off, true); }; addEventListener('pointerdown', off, true); addEventListener('keydown', off, true); });   // 浏览器拦自动播放：提示点一下页面
  } catch (e) {}
  const audioDur = (a.duration && isFinite(a.duration) && a.duration > 0) ? a.duration : sec;
  return audioDur ? audioDur + 0.12 : 0;
}
