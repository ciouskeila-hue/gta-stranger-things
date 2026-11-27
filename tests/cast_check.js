// tests/cast_check.js — 进关卡，等几秒，列出每个角色有没有加载出来、显不显示、在哪
//   URL=http://127.0.0.1:8080/?act1=m33a node C:\Users\pc\gta-pro.js cast-m33a tests\cast_check.js
module.exports = async T => {
  await T.waitFor(`!!(window.__lvl && window.__lvl.cast && window.__lvl.cast.length)`, 120000);
  await T.sleep(Number(process.env.WAIT || 9000));
  const r = await T.ev(`(() => { const L = window.__lvl; return L.cast.map(c => ({ key: c.key, name: c.name, ok: !!c.ok, vis: !!c.vis, mouth: !!c.mouth, face: !!c.faceLife,
    pos: c.pos ? [+c.pos.x.toFixed(1), +c.pos.z.toFixed(1)] : null, scale: c.root ? +c.root.scale.x.toFixed(2) : null })); })()`);
  T.note({ cast: r });
  for (const c of r) console.log(JSON.stringify(c));
  await T.shot('view');
};
