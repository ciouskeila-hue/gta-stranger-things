/* touch.js — 触屏操控（手机浏览器自动适配）
 *
 * 零侵入：不改 game.js / story.js。移动与操作以合成 KeyboardEvent 的形式
 * 发给 window（游戏本身就监听这些键），视角拖动直接写 __game.state
 * （游戏自带的调试接口）。桌面浏览器不受影响。
 *
 * URL 参数：
 *   ?tlog=1     每 10 秒把触屏计数 / 状态上报到 /__clientlog（服务器 client.log）
 *   ?tsens=1.5  视角灵敏度倍率（0.2 ~ 4）
 * 手机上长按顶部「隐藏触屏」按钮 1 秒 = 立即上报一次当前状态。
 */
(function () {
  'use strict';

  /* 判定移动端 / 触屏设备：
     1. UA 命中 Android / iPhone / iPad / Mobile（安卓/手机浏览器最可靠依据）
     2. 或 matchMedia pointer: coarse（触屏粗指针）且不是纯鼠标
     3. 或 navigator.maxTouchPoints > 0
     4. 兜底：首个 touchstart 事件触发时强制激活 */
  var UA = navigator.userAgent || '';
  var isMobileUA = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile/i.test(UA);
  var maxTP = typeof navigator.maxTouchPoints === 'number' ? navigator.maxTouchPoints : 0;
  var hasTouchPoints = maxTP > 0;
  var coarseMatches = !!(window.matchMedia && matchMedia('(pointer: coarse)').matches);
  var anyFineMatches = !!(window.matchMedia && matchMedia('(any-pointer: fine)').matches);
  var primaryCoarse = coarseMatches && (!anyFineMatches || isMobileUA);
  var isTouch = isMobileUA || primaryCoarse || (hasTouchPoints && !anyFineMatches);

  var QS = location.search || '';
  var TLOG = /[?&]tlog=1(&|$)/.test(QS);
  var sensM = /[?&]tsens=([\d.]+)/.exec(QS);
  var LOOK_SENS = 0.0045 * (sensM ? Math.max(0.2, Math.min(4, parseFloat(sensM[1]) || 1)) : 1);
  var PITCH_TP = [-0.9, 0.6], PITCH_FP = [-1.5, 1.25];   /* 与 game.js 的 PITCH_TP / PITCH_FP 一致 */

  /* 调试计数：验证触屏回调是否真的触发（无副作用，?tlog=1 时定时上报） */
  window.__touchDebug = { joy: 0, btn: 0, look: 0, key: 0, reset: 0, fallback: 0 };

  /* 用户手动开 / 关触屏的选择要记住，否则下一次触摸 / 转屏又会被自动打开 */
  var PREF_KEY = 'hawkins.touchUI';
  function loadPref() { try { return localStorage.getItem(PREF_KEY); } catch (e) { return null; } }
  function savePref(v) { try { localStorage.setItem(PREF_KEY, v); } catch (e) {} }
  var userPref = loadPref();   /* 'on' | 'off' | null */

  /* ---------------- 样式 ----------------
     布局原则（单位 px，从右下角量）：所有按钮落在右下 ~270×170（横屏）/ ~210×260（竖屏）
     的区域里，互不重叠，也不碰右上角的小地图和左下的摇杆；四周都加 safe-area。
     「跳过」只在过场 / 序章 / 关卡里出现，那时「地图」是隐藏的，所以两者共用一个位置。 */
  var css = [
    '#touchUI{position:fixed;inset:0;z-index:45;pointer-events:none;display:none;',
    '  --sb:env(safe-area-inset-bottom,0px);--sr:env(safe-area-inset-right,0px);--sl:env(safe-area-inset-left,0px)}',
    'body.touch #touchUI{display:block}',
    '#start:not(.hidden)~#touchUI{display:none}',
    '#touchUI *{touch-action:none;-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent}',
    '#lookArea{position:absolute;top:0;right:0;width:55%;height:100%;pointer-events:auto}',
    '#joyWrap{position:absolute;left:calc(24px + var(--sl));bottom:calc(28px + var(--sb));width:128px;height:128px;pointer-events:auto}',
    '#joyBase{position:absolute;inset:0;border-radius:50%;background:rgba(127,212,255,.10);',
    '  border:2px solid rgba(127,212,255,.45)}',
    '#joyKnob{position:absolute;left:50%;top:50%;width:56px;height:56px;margin:-28px 0 0 -28px;',
    '  border-radius:50%;background:rgba(127,212,255,.35);border:2px solid rgba(191,233,255,.7)}',
    '#joyLabel{position:absolute;left:-20px;right:-20px;top:134px;text-align:center;font-size:11px;',
    '  letter-spacing:2px;color:rgba(210,240,255,.88);text-shadow:0 1px 3px rgba(0,0,0,.85);white-space:nowrap}',
    '.tbtn{position:absolute;pointer-events:auto;width:48px;height:48px;border-radius:50%;display:flex;',
    '  align-items:center;justify-content:center;font-weight:700;font-size:13px;color:#eaf6ff;letter-spacing:2px;',
    '  background:rgba(16,28,42,.68);border:2px solid rgba(127,212,255,.65);text-shadow:0 1px 3px rgba(0,0,0,.85)}',
    '.tbtn:active,.tbtn.on{background:rgba(127,212,255,.4)}',
    /* 横屏（默认） */
    '#btnJump{right:calc(20px + var(--sr));bottom:calc(22px + var(--sb));width:76px;height:76px;font-size:17px}',
    '#btnAtk{right:calc(108px + var(--sr));bottom:calc(26px + var(--sb));width:64px;height:64px;font-size:15px}',
    '#btnTK{right:calc(30px + var(--sr));bottom:calc(110px + var(--sb));width:56px;height:56px;color:#b9ffd0;border-color:rgba(120,255,170,.5)}',
    '#btnHero{right:calc(102px + var(--sr));bottom:calc(102px + var(--sb))}',
    '#btnAct{right:calc(162px + var(--sr));bottom:calc(96px + var(--sb))}',
    '#btnView{right:calc(222px + var(--sr));bottom:calc(84px + var(--sb))}',
    '#btnMap{right:calc(184px + var(--sr));bottom:calc(26px + var(--sb))}',
    '#btnSkip{right:calc(184px + var(--sr));bottom:calc(28px + var(--sb));width:64px;height:44px;border-radius:22px;display:none}',
    '#btnRevive{left:50%;bottom:calc(26vh + var(--sb));transform:translateX(-50%);width:150px;height:56px;border-radius:28px;',
    '  font-size:16px;display:none;color:#ffe1dc;background:rgba(120,20,24,.6);border-color:rgba(255,120,110,.7)}',
    /* 竖屏：按钮往上堆，左右不跟摇杆抢地方（320px 宽也放得下） */
    '@media (orientation: portrait){' +
    '  #joyWrap{left:calc(18px + var(--sl));bottom:calc(52px + var(--sb))}' +
    '  #btnJump{right:calc(18px + var(--sr));bottom:calc(52px + var(--sb));width:72px;height:72px}' +
    '  #btnAtk{right:calc(102px + var(--sr));bottom:calc(56px + var(--sb));width:60px;height:60px}' +
    '  #btnTK{right:calc(24px + var(--sr));bottom:calc(138px + var(--sb))}' +
    '  #btnHero{right:calc(100px + var(--sr));bottom:calc(132px + var(--sb))}' +
    '  #btnAct{right:calc(92px + var(--sr));bottom:calc(198px + var(--sb))}' +
    '  #btnView{right:calc(154px + var(--sr));bottom:calc(200px + var(--sb))}' +
    '  #btnMap{right:calc(24px + var(--sr));bottom:calc(212px + var(--sb))}' +
    '  #btnSkip{right:calc(24px + var(--sr));bottom:calc(212px + var(--sb))}' +
    '  body.touch #minimap{width:100px;height:100px}' +
    '}',
    /* 过场：只留跳（= 继续）、跳过、视角区（轻点 = 继续） */
    'body.cinema #btnSkip{display:flex}',
    'body.cinema #joyWrap,body.cinema #btnAtk,body.cinema #btnMap,body.cinema #btnHero,body.cinema #btnAct,body.cinema #btnView,body.cinema #btnTK{display:none}',
    /* 序章 / 章节关卡：prologue.js / levelkit.js 会把 #touchUI 一起藏掉，这里用更高优先级放出来。
       关卡里只留：摇杆、视角、跳/继续、互动（E）、念力（按住蓄力 = E）、跳过 */
    'body.touch.prologue #touchUI,body.touch.level #touchUI{display:block!important}',
    'body.prologue #btnMap,body.prologue #btnHero,body.prologue #btnAct,body.prologue #btnView,body.level #btnMap,body.level #btnHero,body.level #btnAct,body.level #btnView{display:none!important}',
    'body.prologue #btnSkip,body.level #btnSkip{display:flex}',
    'body.level #btnTK{display:none}',
    /* 被打倒：只剩「复活」（= H）和视角区 */
    'body.tdown #btnRevive{display:flex!important}',
    'body.tdown #touchUI>.tbtn:not(#btnRevive),body.tdown #joyWrap{display:none!important}',
    /* 世界地图打开时：视角区会挡住地图右半边的点击，只留「地图」按钮用来关闭 */
    '#mapview:not(.hidden)~#touchUI>:not(#btnMap){display:none!important}',
    '#mapview:not(.hidden)~#touchUI>#btnMap{display:flex!important}',
    /* 开关：放顶部正中，不压小地图 / 任务栏；只在触屏设备上出现 */
    '#touchToggle{position:fixed;top:calc(10px + env(safe-area-inset-top,0px));left:50%;transform:translateX(-50%);',
    '  z-index:46;display:none;font-size:11.5px;letter-spacing:1px;color:#c4d6e4;opacity:.94;',
    '  border:1px solid rgba(120,180,220,.35);border-radius:4px;padding:6px 10px;background:rgba(20,30,40,.6);',
    '  touch-action:none;-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent}',
    'body.tcap #touchToggle{display:block}',
    'html body.tcap.prologue #touchToggle,html body.tcap.level #touchToggle{display:block!important}',
    '#touchToggle.sent{color:#b9ffd0;border-color:rgba(120,255,170,.6)}',
    '#touchKeys{margin-top:16px;font-size:12.5px;line-height:2;color:#93a5b5;letter-spacing:1px}',
    '#touchKeys b{color:#7fd4ff;font-weight:600}',
    'body.touch #keys{display:none}',
    /* 触屏模式下的 HUD 瘦身：调试面板隐藏，小地图挪到右上角缩小，日志隐藏 */
    'body.touch #hud-tr{display:none}',
    'body.touch #hud-tl{padding:7px 10px;min-width:0;font-size:11px}',
    'body.touch #area{font-size:15px}',
    'body.touch #minimap{width:120px;height:120px;right:calc(14px + env(safe-area-inset-right,0px));bottom:auto;top:14px}',
    'body.touch #log{display:none}',
    'body.touch #crosshair{display:none}',
    'body.touch #skipHint{display:none}',
    'body.touch #quest{top:150px;left:10px;right:10px;max-width:none;min-width:0}',
    'body.touch #subtitle{bottom:24vh}',
    'body.touch #subText{font-size:17px}',
    'body.touch #tcSc{font-size:26px;letter-spacing:6px}',
    'body.touch #prompt{bottom:32vh}',
  ].join('\n');
  var st = document.createElement('style');
  st.textContent = css;
  document.head.appendChild(st);

  /* ---------------- DOM ---------------- */
  var ui = document.createElement('div');
  ui.id = 'touchUI';
  ui.innerHTML =
    '<div id="lookArea"></div>' +
    '<div id="joyWrap"><div id="joyBase"></div><div id="joyKnob"></div>' +
    '<div id="joyLabel">移动 · 推满奔跑</div></div>' +
    '<div class="tbtn" id="btnJump">跳</div>' +
    '<div class="tbtn" id="btnAtk">攻击</div>' +
    '<div class="tbtn" id="btnMap">地图</div>' +
    '<div class="tbtn" id="btnHero">换人</div>' +
    '<div class="tbtn" id="btnAct">动作</div>' +
    '<div class="tbtn" id="btnView">人称</div>' +
    '<div class="tbtn" id="btnTK">念力</div>' +
    '<div class="tbtn" id="btnSkip">跳过</div>' +
    '<div class="tbtn" id="btnRevive">复活</div>';
  document.body.appendChild(ui);
  /* 开关单独放：它不能跟着触屏 UI 一起被隐藏，否则藏起来就再也打不开 */
  var tog = document.createElement('div');
  tog.id = 'touchToggle';
  document.body.appendChild(tog);

  /* 开始界面：触屏设备显示触屏操作说明 */
  if (isTouch) {
    var box = document.getElementById('startbox');
    var keysEl = document.getElementById('keys');
    if (box && keysEl) {
      var tk = document.createElement('div');
      tk.id = 'touchKeys';
      tk.innerHTML = '<b>左侧摇杆</b> 移动 · 推满奔跑<br>' +
        '<b>右侧滑动</b> 转视角 · 过场里轻点 = 继续<br>' +
        '<b>跳 / 攻击 / 念力</b> 按钮操作 · 对白时点“跳”继续<br>' +
        '<b>顶部按钮</b> 隐藏 / 显示触屏 · 长按 1 秒上报调试信息';
      box.insertBefore(tk, keysEl.nextSibling);
    }
  }

  /* ---------------- 调试上报（发到 serve.js 的 /__clientlog） ---------------- */
  function report(kind, data) {
    try {
      var body = JSON.stringify({ kind: kind, t: Math.round(performance.now()), data: data });
      if (navigator.sendBeacon && navigator.sendBeacon('./__clientlog', body)) return;
      if (window.fetch) fetch('./__clientlog', { method: 'POST', body: body, keepalive: true }).catch(function () {});
    } catch (e) {}
  }
  function bodyModes() {
    var c = document.body.classList;
    return ['touch', 'cinema', 'prologue', 'level', 'tdown'].filter(function (k) { return c.contains(k); });
  }
  function envInfo() {
    return {
      ua: UA, isTouch: isTouch, isMobileUA: isMobileUA, maxTouchPoints: maxTP,
      coarse: coarseMatches, anyFine: anyFineMatches, pref: userPref,
      vw: innerWidth, vh: innerHeight, dpr: window.devicePixelRatio || 1,
      portrait: innerHeight > innerWidth, modes: bodyModes(),
    };
  }

  /* ---------------- 按键合成 ---------------- */
  var KEY_NAME = {
    KeyW: 'w', KeyA: 'a', KeyS: 's', KeyD: 'd',
    Space: ' ', ShiftLeft: 'Shift', KeyE: 'e', KeyH: 'h',
    KeyZ: 'z', Tab: 'Tab', Backspace: 'Backspace', KeyR: 'r', KeyV: 'v', KeyQ: 'q', KeyG: 'g',
  };
  var held = {};
  function setKey(code, down) {
    if (down && held[code]) return;
    if (!down && !held[code]) return;
    held[code] = !!down;
    window.__touchDebug.key++;
    window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', {
      code: code, key: KEY_NAME[code] || code, bubbles: true, cancelable: true,
    }));
  }
  function tapKey(code) {
    setKey(code, true);
    setTimeout(function () { setKey(code, false); }, 90);
  }

  /* ---------------- 虚拟摇杆 ---------------- */
  var joyWrap = document.getElementById('joyWrap');
  var joyKnob = document.getElementById('joyKnob');
  var joyId = null;
  var MOVE_KEYS = ['KeyW', 'KeyS', 'KeyA', 'KeyD', 'ShiftLeft'];

  function setMove(x, y) {
    var want = {};
    if (y < -0.25) want.KeyW = true;
    if (y > 0.25) want.KeyS = true;
    if (x < -0.25) want.KeyA = true;
    if (x > 0.25) want.KeyD = true;
    if (Math.hypot(x, y) > 0.85) want.ShiftLeft = true;
    for (var i = 0; i < MOVE_KEYS.length; i++) setKey(MOVE_KEYS[i], !!want[MOVE_KEYS[i]]);
  }
  function joyVec(t) {
    var r = joyWrap.getBoundingClientRect();
    var cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    var dx = t.clientX - cx, dy = t.clientY - cy;
    var max = r.width / 2 || 64, len = Math.hypot(dx, dy);
    if (len > max) { dx *= max / len; dy *= max / len; }
    joyKnob.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
    return { x: dx / max, y: dy / max };
  }
  function joyEnd() {
    joyId = null;
    joyKnob.style.transform = '';
    setMove(0, 0);
  }
  joyWrap.addEventListener('touchstart', function (e) {
    e.preventDefault();
    if (joyId !== null) return;            /* 第二根手指按到摇杆上：不抢第一根的控制 */
    window.__touchDebug.joy++;
    var t = e.changedTouches[0];
    joyId = t.identifier;
    var v = joyVec(t);
    setMove(v.x, v.y);
  }, { passive: false });
  joyWrap.addEventListener('touchmove', function (e) {
    e.preventDefault();
    for (var i = 0; i < e.changedTouches.length; i++) {
      var t = e.changedTouches[i];
      if (t.identifier === joyId) {
        var v = joyVec(t);
        setMove(v.x, v.y);
      }
    }
  }, { passive: false });
  function joyUp(e) {
    e.preventDefault();
    for (var i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === joyId) joyEnd();
    }
  }
  joyWrap.addEventListener('touchend', joyUp, { passive: false });
  joyWrap.addEventListener('touchcancel', joyUp, { passive: false });

  /* ---------------- 视角拖动（右侧空白区） ---------------- */
  var lookArea = document.getElementById('lookArea');
  var lookId = null, lookX = 0, lookY = 0, lookMoved = 0, lookT0 = 0;
  lookArea.addEventListener('touchstart', function (e) {
    e.preventDefault();
    if (lookId !== null) return;
    var t = e.changedTouches[0];
    lookId = t.identifier;
    lookX = t.clientX; lookY = t.clientY;
    lookMoved = 0; lookT0 = Date.now();
  }, { passive: false });
  lookArea.addEventListener('touchmove', function (e) {
    e.preventDefault();
    for (var i = 0; i < e.changedTouches.length; i++) {
      var t = e.changedTouches[i];
      if (t.identifier !== lookId) continue;
      window.__touchDebug.look++;
      var dx = t.clientX - lookX, dy = t.clientY - lookY;
      lookX = t.clientX; lookY = t.clientY;
      lookMoved += Math.abs(dx) + Math.abs(dy);
      var s = window.__game && window.__game.state;
      if (s) {
        s.yaw -= dx * LOOK_SENS;
        s.lookT = performance.now();     /* 玩家在自己转视角，镜头先不自动跟 */
        var lim = s.fp ? PITCH_FP : PITCH_TP;
        s.pitch = Math.max(lim[0], Math.min(lim[1], s.pitch - dy * LOOK_SENS));
      }
    }
  }, { passive: false });
  lookArea.addEventListener('touchend', function (e) {
    e.preventDefault();
    for (var i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier !== lookId) continue;
      /* 过场里轻点空白处 = 继续对白（和点空格一样） */
      if (lookMoved < 12 && Date.now() - lookT0 < 300 &&
          document.body.classList.contains('cinema')) tapKey('Space');
      lookId = null;
    }
  }, { passive: false });
  lookArea.addEventListener('touchcancel', function (e) {
    e.preventDefault();
    lookId = null;
  }, { passive: false });

  /* ---------------- 按钮 ---------------- */
  function holdBtn(id, code) {
    var el = document.getElementById(id);
    var tid = null;
    el.addEventListener('touchstart', function (e) {
      e.preventDefault();
      if (tid !== null) return;
      tid = e.changedTouches[0].identifier;
      window.__touchDebug.btn++;
      el.classList.add('on');
      setKey(code, true);
    }, { passive: false });
    var up = function (e) {
      e.preventDefault();
      for (var i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier !== tid) continue;
        tid = null;
        el.classList.remove('on');
        setKey(code, false);
      }
    };
    el.addEventListener('touchend', up, { passive: false });
    el.addEventListener('touchcancel', up, { passive: false });
    el._reset = function () { tid = null; el.classList.remove('on'); };
  }
  function tapBtn(id, code) {
    var el = document.getElementById(id);
    el.addEventListener('touchstart', function (e) {
      e.preventDefault();
      window.__touchDebug.btn++;
      tapKey(code);
    }, { passive: false });
  }
  holdBtn('btnJump', 'Space');   /* 跳跃；过场里就是“继续对白” */
  holdBtn('btnAtk', 'KeyE');     /* 攻击 / 交谈 */
  tapBtn('btnMap', 'KeyZ');      /* 世界地图（再点一次关闭） */
  tapBtn('btnHero', 'KeyR');     /* 选人菜单 */
  tapBtn('btnAct', 'KeyQ');      /* 动作菜单 */
  tapBtn('btnView', 'KeyG');     /* 第一 / 第三人称 */
  holdBtn('btnTK', 'KeyE');      /* 念力 = 互动键：按住蓄力（序章里推东西），松开发出 */
  tapBtn('btnSkip', 'Backspace');/* 跳过过场 */
  tapBtn('btnRevive', 'KeyH');   /* 倒地后复活 */

  /* ---------------- 防卡键 ----------------
     切后台 / 来电 / 过场开始时按钮被藏掉，浏览器可能收不到 touchend：
     这时把所有合成出来的按键都松开，摇杆复位。否则 game.js 在 blur 时清了 keys，
     但这里的 held 还记着“按下”，下次推摇杆会被当成重复按下直接忽略 → 角色动不了。 */
  function releaseAll(why) {
    var any = false;
    for (var c in held) if (held[c]) { setKey(c, false); any = true; }
    joyId = null; joyKnob.style.transform = '';
    lookId = null;
    ['btnJump', 'btnAtk', 'btnTK'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el && el._reset) el._reset();
    });
    if (any) {
      window.__touchDebug.reset++;
      if (TLOG) report('touch-release', { why: why, modes: bodyModes() });
    }
  }
  window.addEventListener('blur', function () { releaseAll('blur'); });
  window.addEventListener('pagehide', function () { releaseAll('pagehide'); });
  document.addEventListener('visibilitychange', function () { if (document.hidden) releaseAll('hidden'); });

  /* 过场 / 序章 / 关卡 / 倒地 / 地图 切换时，有些按钮会被藏掉：同样全部松开 */
  var lastMode = '';
  function modeKey() {
    var mv = document.getElementById('mapview');
    return bodyModes().filter(function (k) { return k !== 'touch'; }).join(',') +
      (mv && !mv.classList.contains('hidden') ? ',map' : '');
  }
  if (window.MutationObserver) {
    var mo = new MutationObserver(function () {
      var m = modeKey();
      if (m !== lastMode) { lastMode = m; releaseAll('mode:' + m); }
    });
    mo.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    var mv = document.getElementById('mapview');
    if (mv) mo.observe(mv, { attributes: true, attributeFilter: ['class'] });
    lastMode = modeKey();
  }

  /* 倒地检测：game.js 的 __game.down 调试接口；倒地时显示「复活」按钮 */
  setInterval(function () {
    var d = null;
    try { d = window.__game && window.__game.down; } catch (e) {}
    var on = !!(d && d.down);
    if (on !== document.body.classList.contains('tdown')) document.body.classList.toggle('tdown', on);
  }, 300);

  /* ---------------- 开关 ---------------- */
  function applyTouch(on) {
    document.body.classList.toggle('touch', on);
    document.body.classList.add('tcap');
    tog.textContent = on ? '隐藏触屏' : '显示触屏';
    if (!on) releaseAll('off');
  }
  function userToggle() {
    var on = !document.body.classList.contains('touch');
    userPref = on ? 'on' : 'off';
    savePref(userPref);
    applyTouch(on);
  }
  /* 轻点 = 开 / 关；长按 1 秒 = 上报一次调试信息 */
  var togTimer = null;
  tog.addEventListener('touchstart', function (e) {
    e.preventDefault();
    clearTimeout(togTimer);
    togTimer = setTimeout(function () {
      togTimer = null;
      report('touch-manual', { env: envInfo(), snap: snapshot() });
      tog.classList.add('sent');
      tog.textContent = '已上报';
      setTimeout(function () {
        tog.classList.remove('sent');
        tog.textContent = document.body.classList.contains('touch') ? '隐藏触屏' : '显示触屏';
      }, 1200);
    }, 1000);
  }, { passive: false });
  tog.addEventListener('touchend', function (e) {
    e.preventDefault();
    if (togTimer) { clearTimeout(togTimer); togTimer = null; userToggle(); }
  }, { passive: false });
  tog.addEventListener('touchcancel', function () { clearTimeout(togTimer); togTimer = null; });
  tog.addEventListener('click', userToggle);   /* 桌面鼠标 */

  /* 初始状态：用户手动选过就听用户的；否则触屏设备自动打开 */
  if (userPref === 'off') applyTouch(false);
  else if (userPref === 'on' || isTouch) applyTouch(true);
  else tog.textContent = '显示触屏';

  /* 兜底：检测没认出来、但实际收到了触摸 → 打开（用户明确关掉过就不再自动打开） */
  window.addEventListener('touchstart', function () {
    if (document.body.classList.contains('touch') || userPref === 'off') return;
    window.__touchDebug.fallback++;
    applyTouch(true);
    report('touch-fallback', envInfo());
  }, { passive: true, capture: true });

  /* 转屏 / 视口变化：触屏设备保持 touch 模式（除非用户关掉了） */
  function keepOn() {
    if (isTouch && userPref !== 'off' && !document.body.classList.contains('touch')) applyTouch(true);
  }
  window.addEventListener('orientationchange', function () { releaseAll('orientation'); keepOn(); });
  window.addEventListener('resize', keepOn);

  /* ---------------- 调试快照 / 定时上报 ---------------- */
  function snapshot() {
    var g = window.__game, s = g && g.state;
    return {
      dbg: JSON.parse(JSON.stringify(window.__touchDebug)),
      held: Object.keys(held).filter(function (k) { return held[k]; }),
      joy: joyId !== null, look: lookId !== null,
      modes: modeKey(), vw: innerWidth, vh: innerHeight,
      game: !!g, running: s ? !!s.running : null, fp: s ? !!s.fp : null,
      yaw: s ? +(+s.yaw).toFixed(2) : null, pitch: s ? +(+s.pitch).toFixed(2) : null,
    };
  }
  window.__touchReport = function () { report('touch-manual', { env: envInfo(), snap: snapshot() }); };

  if (isTouch || TLOG) setTimeout(function () { report('touch-init', envInfo()); }, 1500);
  if (TLOG) {
    var lastSum = -1;
    setInterval(function () {
      var d = window.__touchDebug, sum = d.joy + d.btn + d.look + d.key + d.reset;
      if (sum === lastSum) return;
      lastSum = sum;
      report('touch-tick', snapshot());
    }, 10000);
  }
})();
