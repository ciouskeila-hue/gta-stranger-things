// tests/m21m27/smoke.js — 载入一关（URL 里给 ?act1=<id>&from=<cp>），等到可玩，截两张图，记帧率和报错
module.exports = async T => {
  const H = require('./lib.js')(T);
  const ok = await H.waitLvl();
  T.note({ booted: ok });
  await T.sleep(1500); await T.shot('boot');
  await H.log('boot');
  const play = await H.waitPlay(90000, true);
  T.note({ play });
  await T.sleep(2500);
  await H.log('play'); await T.shot('play');
  await T.sleep(4000);
  T.note({ fps: await H.fps(), blocked: await H.blocked() });
};
