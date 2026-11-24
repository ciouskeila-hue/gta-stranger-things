/* touch.js — 触屏操控（手机浏览器自动适配）
 *
 * 零侵入：不改 game.js / story.js。移动与操作以合成 KeyboardEvent 的形式
 * 发给 window（游戏本身就监听这些键），视角拖动直接写 __game.state
 * （游戏自带的调试接口）。桌面浏览器不受影响。
 */
(function () {
  'use strict';

  /* 主指针是触屏（手机 / 平板）才默认打开触屏按钮。带触摸屏的笔记本（主指针是鼠标 / 触控板）
     默认不显示，手指真的碰了屏幕再自动打开 —— 桌面上不该一直挡着画面 */
  var primaryCoarse = !!(window.matchMedia && matchMedia('(pointer: coarse)').matches) &&
    !(window.matchMedia && matchMedia('(any-pointer: fine)').matches);
  var isTouch = primaryCoarse;
  /* 调试计数：验证触屏回调是否真的触发（排查用，无副作用） */
  window.__touchDebug = { joy: 0, btn: 0, look: 0, key: 0 };

  /* ---------------- 样式 ---------------- */
  var css = [
    '#touchUI{position:fixed;inset:0;z-index:45;pointer-events:none;display:none}',
    'body.touch #touchUI{display:block}',
    '#start:not(.hidden)~#touchUI{display:none}',
    '#touchUI *{touch-action:none;-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent}',
    '#lookArea{position:absolute;top:0;right:0;width:55%;height:100%;pointer-events:auto}',
    '#joyWrap{position:absolute;left:24px;bottom:32px;width:128px;height:128px;pointer-events:auto}',
    '#joyBase{position:absolute;inset:0;border-radius:50%;background:rgba(127,212,255,.10);',
    '  border:2px solid rgba(127,212,255,.45)}',
    '#joyKnob{position:absolute;left:50%;top:50%;width:56px;height:56px;margin:-28px 0 0 -28px;',
    '  border-radius:50%;background:rgba(127,212,255,.35);border:2px solid rgba(191,233,255,.7)}',
    '#joyLabel{position:absolute;left:0;right:0;top:136px;text-align:center;font-size:11px;',
    '  letter-spacing:2px;color:rgba(191,233,255,.6)}',
    '.tbtn{position:absolute;pointer-events:auto;border-radius:50%;display:flex;align-items:center;',
    '  justify-content:center;font-weight:700;color:#eaf6ff;letter-spacing:2px;',
    '  background:rgba(20,34,48,.55);border:2px solid rgba(127,212,255,.5)}',
    '.tbtn:active{background:rgba(127,212,255,.4)}',
    '#btnJump{right:24px;bottom:32px;width:76px;height:76px;font-size:17px}',
    '#btnAtk{right:112px;bottom:118px;width:64px;height:64px;font-size:15px}',
    '#btnMap{right:36px;bottom:126px;width:52px;height:52px;font-size:13px}',
    '#btnHero{right:104px;bottom:196px;width:52px;height:52px;font-size:13px}',
    '#btnAct{right:104px;bottom:264px;width:52px;height:52px;font-size:13px}',
    '#btnView{right:172px;bottom:264px;width:52px;height:52px;font-size:13px}',
    '#btnTK{right:172px;bottom:196px;width:52px;height:52px;font-size:13px;color:#b9ffd0;border-color:rgba(120,255,170,.5)}',
    '#btnSkip{right:24px;bottom:126px;width:64px;height:44px;border-radius:22px;font-size:13px;display:none}',
    'body.cinema #btnSkip{display:flex}',
    'body.cinema #joyWrap,body.cinema #btnAtk,body.cinema #btnMap,body.cinema #btnHero,body.cinema #btnAct,body.cinema #btnView,body.cinema #btnTK{display:none}',
    /* 序章 / 章节关卡里也要有触屏操作（以前被关卡的 HUD 隐藏规则一起藏掉了，手机上开局就没法动）。
       关卡里只留：摇杆、视角、跳/继续、互动（E）、念力（按住蓄力 = E）、跳过 */
    'body.touch.prologue #touchUI,body.touch.level #touchUI{display:block!important}',
    'body.touch.prologue #touchToggle,body.touch.level #touchToggle{display:block!important;top:auto;bottom:14px;right:auto;left:50%;transform:translateX(-50%);opacity:.6}',
    'body.prologue #btnMap,body.prologue #btnHero,body.prologue #btnAct,body.prologue #btnView,body.level #btnMap,body.level #btnHero,body.level #btnAct,body.level #btnView{display:none!important}',
    'body.prologue #btnSkip,body.level #btnSkip{display:flex}',
    'body.level #btnTK{display:none}',
    /* 竖屏：按钮挪一挪，别压住字幕和画面中间 */
    '@media (orientation: portrait){#joyWrap{bottom:calc(64px + env(safe-area-inset-bottom))}#btnJump{bottom:calc(64px + env(safe-area-inset-bottom))}' +
    '#btnAtk{bottom:calc(150px + env(safe-area-inset-bottom))}#btnMap{bottom:calc(158px + env(safe-area-inset-bottom))}#btnHero{bottom:calc(228px + env(safe-area-inset-bottom))}' +
    '#btnTK{bottom:calc(228px + env(safe-area-inset-bottom))}#btnAct{bottom:calc(296px + env(safe-area-inset-bottom))}#btnView{bottom:calc(296px + env(safe-area-inset-bottom))}' +
    '#btnSkip{bottom:calc(158px + env(safe-area-inset-bottom));right:24px}}',
    '#touchToggle{position:fixed;top:118px;right:14px;z-index:46;font-size:11px;',
    '  letter-spacing:1px;color:#9fb6c6;border:1px solid rgba(120,180,220,.35);border-radius:4px;',
    '  padding:6px 10px;background:rgba(20,30,40,.6)}',
    '#touchKeys{margin-top:16px;font-size:12.5px;line-height:2;color:#93a5b5;letter-spacing:1px}',
    '#touchKeys b{color:#7fd4ff;font-weight:600}',
    'body.touch #keys{display:none}',
    /* 触屏模式下的 HUD 瘦身：调试面板隐藏，小地图挪到右上角缩小，日志隐藏 */
    'body.touch #hud-tr{display:none}',
    'body.touch #hud-tl{padding:7px 10px;min-width:0;font-size:11px}',
    'body.touch #area{font-size:15px}',
    'body.touch #minimap{width:120px;height:120px;right:14px;bottom:auto;top:14px}',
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
    '<div class="tbtn" id="btnSkip">跳过</div>';
  document.body.appendChild(ui);
  /* 开关单独放：它不能跟着触屏 UI 一起被隐藏，否则藏起来就再也打不开 */
  var tog = document.createElement('div');
  tog.id = 'touchToggle';
  tog.textContent = '隐藏触屏';
  document.body.appendChild(tog);

  /* 开始界面：触屏设备显示触屏操作说明 */
  if (isTouch) {
    var box = document.getElementById('startbox');
    var keys = document.getElementById('keys');
    if (box && keys) {
      var tk = document.createElement('div');
      tk.id = 'touchKeys';
      tk.innerHTML = '<b>左侧摇杆</b> 移动 · 推满奔跑<br>' +
        '<b>右侧滑动</b> 转视角<br>' +
        '<b>跳 / 攻击</b> 按钮操作 · 对白时点“跳”继续';
      box.insertBefore(tk, keys.nextSibling);
    }
  }

  /* ---------------- 按键合成 ---------------- */
  var KEY_NAME = {
    KeyW: 'w', KeyA: 'a', KeyS: 's', KeyD: 'd',
    Space: ' ', ShiftLeft: 'Shift', KeyE: 'e',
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
    var max = r.width / 2, len = Math.hypot(dx, dy);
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
  joyWrap.addEventListener('touchend', function (e) {
    e.preventDefault();
    for (var i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === joyId) joyEnd();
    }
  }, { passive: false });
  joyWrap.addEventListener('touchcancel', joyEnd, { passive: false });

  /* ---------------- 视角拖动（右侧空白区） ---------------- */
  var lookArea = document.getElementById('lookArea');
  var lookId = null, lookX = 0, lookY = 0, lookMoved = 0, lookT0 = 0;
  lookArea.addEventListener('touchstart', function (e) {
    e.preventDefault();
    var t = e.changedTouches[0];
    lookId = t.identifier;
    lookX = t.clientX; lookY = t.clientY;
    lookMoved = 0; lookT0 = Date.now();
  }, { passive: false });
  lookArea.addEventListener('touchmove', function (e) {
    e.preventDefault();
    window.__touchDebug.look++;
    for (var i = 0; i < e.changedTouches.length; i++) {
      var t = e.changedTouches[i];
      if (t.identifier !== lookId) continue;
      var dx = t.clientX - lookX, dy = t.clientY - lookY;
      lookX = t.clientX; lookY = t.clientY;
      lookMoved += Math.abs(dx) + Math.abs(dy);
      var s = window.__game && window.__game.state;
      if (s) {
        s.yaw -= dx * 0.0045;
      s.lookT = performance.now();
        s.pitch = s.fp ? Math.max(-1.4, Math.min(1.25, s.pitch - dy * 0.0045))
                   : Math.max(-0.9, Math.min(0.6, s.pitch - dy * 0.0045));
      }
    }
  }, { passive: false });
  function lookEnd(e) {
    e.preventDefault();
    for (var i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === lookId) {
        /* 过场里轻点空白处 = 继续对白（和点空格一样） */
        if (lookMoved < 12 && Date.now() - lookT0 < 300 &&
            document.body.classList.contains('cinema')) tapKey('Space');
        lookId = null;
      }
    }
  }
  lookArea.addEventListener('touchend', lookEnd, { passive: false });
  lookArea.addEventListener('touchcancel', function (e) {
    e.preventDefault();
    lookId = null;
  }, { passive: false });

  /* ---------------- 按钮 ---------------- */
  function holdBtn(id, code) {
    var el = document.getElementById(id);
    el.addEventListener('touchstart', function (e) {
      e.preventDefault();
      window.__touchDebug.btn++;
      setKey(code, true);
    }, { passive: false });
    var up = function (e) {
      e.preventDefault();
      setKey(code, false);
    };
    el.addEventListener('touchend', up, { passive: false });
    el.addEventListener('touchcancel', up, { passive: false });
  }
  function tapBtn(id, code) {
    var el = document.getElementById(id);
    el.addEventListener('touchstart', function (e) {
      e.preventDefault();
      tapKey(code);
    }, { passive: false });
  }
  holdBtn('btnJump', 'Space');   /* 跳跃；过场里就是“继续对白” */
  holdBtn('btnAtk', 'KeyE');     /* 攻击 / 交谈 */
  tapBtn('btnMap', 'KeyZ');      /* 世界地图 */
  tapBtn('btnHero', 'KeyR');     /* 选人菜单 */
  tapBtn('btnAct', 'KeyQ');      /* 动作菜单 */
  tapBtn('btnView', 'KeyG');     /* 第一 / 第三人称 */
  holdBtn('btnTK', 'KeyE');      /* 念力 = 互动键：按住蓄力（序章里推东西），松开发出 */
  tapBtn('btnSkip', 'Backspace');/* 跳过过场 */

  /* ---------------- 开关 ---------------- */
  function applyTouch(on) {
    document.body.classList.toggle('touch', on);
    document.getElementById('touchToggle').textContent = on ? '隐藏触屏' : '显示触屏';
  }
  document.getElementById('touchToggle').addEventListener('touchstart', function (e) {
    e.preventDefault();
    applyTouch(!document.body.classList.contains('touch'));
  }, { passive: false });
  document.getElementById('touchToggle').addEventListener('click', function () {
    applyTouch(!document.body.classList.contains('touch'));
  });
  if (isTouch) applyTouch(true);
  else window.addEventListener('touchstart', function first() {
    window.removeEventListener('touchstart', first, true);
    if (!document.body.classList.contains('touch')) applyTouch(true);
  }, true);
})();
