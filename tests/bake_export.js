// tests/bake_export.js — 等关卡烘焙区准备好，调用 L.bakeExport()，把 scene.json + scene.bin POST 到 tools/bake_recv.js（默认 8091）
//   先：node tools/bake_recv.js 8091
//   再：URL=http://127.0.0.1:8080/?act1=m03 OUT=act1_m03_in node C:\Users\pc\gta-pro.js bexp-m03 tests\bake_export.js
module.exports = async T => {
  await T.waitFor(`!!(window.__lvl && window.__lvl.bakeExport && window.__lvl.bake)`, 150000);
  await T.waitFor(`!!window.__lvl.warmed`, 60000).catch(() => {});
  const dir = JSON.stringify(process.env.OUT || 'bake_in'), port = process.env.RECV || 8091;
  const r = await T.ev(`(async () => { try {
    const x = window.__lvl.bakeExport(), hash = JSON.parse(x.json).hash;
    const bs = atob(x.bin64), u8 = new Uint8Array(bs.length); for (let i = 0; i < bs.length; i++) u8[i] = bs.charCodeAt(i);
    const up = (name, body) => fetch('http://127.0.0.1:${port}/?dir=' + ${dir} + '&name=' + name, { method: 'POST', body }).then(r => r.text());
    return { hash, json: await up('scene.json', x.json), bin: await up('scene.bin', u8) };
  } catch (e) { return { err: e.message }; } })()`);
  T.note({ r });
};
