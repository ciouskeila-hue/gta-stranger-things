// tests/m21m27/lib.js — 测试小工具（给 node C:\Users\pc\gta-pro.js 的步骤脚本用）
module.exports = (T) => {
  const H = {};
  H.st = () => T.ev(`(()=>{const L=window.__lvl;if(!L)return {gone:1};const d=L.debug();return {id:L.id,phase:L.phase,cp:L.cp,canMove:L.canMove,cine:L.inCine,mode:L.mode,player:d.player,act:d.act,state:d.state,
    fail:(document.querySelector('#lvl .mfail.on .r')||{}).textContent||'',obj:((document.querySelector('#lvl .obj')||{}).textContent||'').slice(0,80),sub:(document.querySelector('#lvl .sub')||{}).textContent||'',fps:L.fpsNow,dpr:L.dynRes&&L.dynRes.p}})()`);
  H.log = async (tag) => { const s = await H.st(); T.note({ [tag]: s }); return s; };
  H.waitLvl = async (ms = 150000) => T.waitFor('!!(window.__lvl && window.__lvl.booted && window.__lvl.K)', ms);
  // 等条件成立；过场中自动按 Enter 跳过（skip=true）
  H.until = async (expr, ms = 30000, skip = false) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      if (await T.ev(expr).catch(() => false)) return true;
      if (skip && await T.ev('!!(window.__lvl&&window.__lvl.inCine)').catch(() => false)) await T.tap('Enter');
      await T.sleep(200);
    }
    return false;
  };
  H.waitPlay = (ms = 60000, skip = true) => H.until('!!(window.__lvl&&window.__lvl.canMove&&!window.__lvl.inCine)', ms, skip);
  H.tele = (x, z, yaw) => T.ev(`(()=>{const L=window.__lvl;L.player.place(${x},${z}${yaw != null ? ',' + yaw : ''});return 1})()`);
  H.look = (yaw, pitch) => T.ev(`(()=>{const s=window.__lvl.api.state;s.yaw=${yaw};s.pitch=${pitch};return 1})()`);
  // 镜头（玩家）朝向某个世界点
  H.lookAt = (x, y, z) => T.ev(`(()=>{const L=window.__lvl,s=L.api.state,h=L.player.head(new L.player.pos.constructor());const dx=${x}-h.x,dy=${y}-h.y,dz=${z}-h.z;s.yaw=Math.atan2(-dx,-dz);s.pitch=Math.atan2(dy,Math.hypot(dx,dz));return [+s.yaw.toFixed(2),+s.pitch.toFixed(2)]})()`);
  H.use = (re) => T.ev(`(()=>{const L=window.__lvl;const it=L.interact.find(i=>${re}.test(typeof i.label==='function'?i.label():i.label)&&i.on());if(!it)return 'none';it.use(it);return 'ok'})()`);
  H.act = () => T.ev(`(()=>{const L=window.__lvl;return L.debug().act})()`);
  // 真的按键走路：每 120 ms 把视角对准目标，按住 W（可以 Shift 跑）
  H.walkTo = async (x, z, { ms = 20000, run = false, r = 0.35 } = {}) => {
    const t0 = Date.now(); await T.down('KeyW'); if (run) await T.down('ShiftLeft');
    let ok = false;
    try {
      while (Date.now() - t0 < ms) {
        const p = await T.ev(`(()=>{const L=window.__lvl;if(!L||!L.player)return null;const P=L.player.pos,s=L.api.state;const dx=${x}-P.x,dz=${z}-P.z;s.yaw=Math.atan2(-dx,-dz);return [P.x,P.z,Math.hypot(dx,dz),L.canMove]})()`).catch(() => null);
        if (!p) break;
        if (p[2] < r) { ok = true; break; }
        await T.sleep(120);
      }
    } finally { await T.up('KeyW'); if (run) await T.up('ShiftLeft'); }
    return ok;
  };
  H.walkPath = async (pts, o) => { for (const [x, z] of pts) { if (!(await H.walkTo(x, z, o))) return false; } return true; };
  H.holdKey = async (k, ms) => { await T.down(k); await T.sleep(ms); await T.up(k); };
  H.fails = () => T.ev(`(()=>{const L=window.__lvl;return L&&L.K?L.K.fails:null})()`);
  H.fps = () => T.ev(`(()=>{const L=window.__lvl;const m=L&&L._dr;if(!m||!m.log.length)return null;const a=m.log.slice(-60);return {n:a.length,avg:+(a.reduce((x,y)=>x+y,0)/a.length).toFixed(1),min:Math.min(...a),dpr:L.dynRes.p}})()`);
  H.blocked = () => T.ev(`(()=>{const L=window.__lvl;return L&&L.blockedShots?L.blockedShots.slice(0,12):null})()`);
  H.gone = () => T.ev('!window.__lvl');
  return H;
};
