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
  const ready = await T.ev('({hook:typeof window.__pro.debugLiftPerson,actor:window.__pro.cast.brenner.ok})');
  T.note({testHook:ready});
  if (ready.hook !== 'function' || !ready.actor) throw new Error('Animation review hook or Brenner model unavailable');
  const started = await T.ev('window.__pro.debugLiftPerson("brenner")');
  await T.sleep(500);
  const initial = await T.ev('window.__pro.debugLiftState("brenner")');
  T.note({started,initial});
  if (!started || !initial || initial.mode !== 'held') throw new Error('Brenner did not enter held state');
  for (let i=1;i<=6;i++) {
    const ok = await T.ev('window.__pro.debugSetLiftCharge("brenner",' + (i/6).toFixed(3) + ')');
    await T.sleep(1000);
    const state = await T.ev('window.__pro.debugLiftState("brenner")');
    T.note({second:i,ok,state});
    if (!state || state.mode !== 'held') throw new Error('Brenner left held state at second ' + i);
    await T.shot(String(i).padStart(2,'0') + 's charge / struggle');
  }
  const released = await T.ev('window.__pro.debugReleasePerson("brenner",1)');
  await T.sleep(1100);
  const after = await T.ev('window.__pro.debugLiftState("brenner")');
  T.note({released,after});
  await T.shot('07s release / impact');
};
