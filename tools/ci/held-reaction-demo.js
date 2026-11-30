// Deterministic one-frame-per-second telekinetic reaction demo.
module.exports = async T => {
  T.mark('load game');
  await T.waitFor('document.readyState === "complete" && !!document.querySelector("#go")', 180000);
  await T.ev('document.querySelector("#go").click()');
  await T.waitFor('!!(window.__pro && window.__pro.cast && window.__game)', 240000);
  T.mark('load trial checkpoint');
  await T.ev('window.__pro.skipTo("trial")');
  await T.waitFor('window.__pro && window.__pro.phase === "00B" && !window.__pro.inCine', 180000);
  await T.sleep(2200);
  await T.shot('00 baseline');
  const target = await T.ev('(() => {const a=window.__pro.cast.brenner,g=window.__game,p=a.bones.head.getWorldPosition(new a.root.position.constructor());return {p:p.toArray(),root:a.root.position.toArray(),ok:a.ok,visible:a.root.visible}})()');
  T.note({target});
  await T.ev(`(() => {const g=window.__game,c=g.camera.position,S=g.state,dx=${target.p[0]}-c.x,dy=${target.p[1]}-c.y,dz=${target.p[2]}-c.z;S.yaw=Math.atan2(-dx,-dz);S.pitch=Math.atan2(dy,Math.hypot(dx,dz));window.__pro.TK.allowed=true;return 1})()`);
  await T.sleep(1800);
  const aimed = await T.ev('window.__pro.debug()');
  T.note({aimedAt:aimed.tk.cand,debug:aimed.tk});
  if (aimed.tk.cand !== 'npc_brenner') throw new Error('Could not acquire Brenner for telekinesis demo: ' + JSON.stringify(aimed.tk));
  await T.ev('window.__pro.onMouseDown({button:0})');
  await T.sleep(1000);
  const start = await T.ev('window.__pro.debug()');
  T.note({holdingStarted:start.tk.holding,charge:start.tk.charge});
  if (!start.tk.holding) throw new Error('Telekinetic hold did not start');
  for (let i=1;i<=6;i++) { await T.sleep(1000); await T.shot(String(i).padStart(2,'0') + 's charge / struggle'); }
  const held = await T.ev('window.__pro.debug()');
  T.note({held:held.tk, npc:held.cast && held.cast.brenner});
  await T.ev('window.__pro.onMouseUp({button:0})');
  await T.sleep(1100);
  await T.shot('07s release / impact');
  await T.ev('window.__PFR && window.__PFR.stop && window.__PFR.stop()');
};
