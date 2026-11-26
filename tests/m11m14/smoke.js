// 冒烟：载入、截几张图、记报错（URL 由环境变量给）
module.exports = async T => {
  const K = require('./lib.js')(T);
  await K.waitLvl();
  for (let i = 0; i < 6; i++) { await T.sleep(1500); T.note(await K.dbg()); await T.shot('smoke' + i); }
  T.note(await K.fps());
};
