// Membrane removal + hole repair for T-pose generated character meshes (single primitive, indexed).
// node gta-meshfix.js <in.glb> <out.glb>
//  1) kill long "web" triangles + everything under the sleeve outside the torso (T-pose geometry)
//  2) peel ragged fins/strands near the cut (triangles with >=2 open edges), a few rounds
//  3) zip each open loop near the cut closed (greedy ear clipping: shortest new edge first)
// Output keeps every vertex (weights/UV untouched); only the index buffer changes (may grow → rebuilt).
const fs = require('fs');
const [IN, OUT] = process.argv.slice(2);
const src = fs.readFileSync(IN);
const jl = src.readUInt32LE(12), J = JSON.parse(src.slice(20, 20 + jl).toString('utf8'));
const binOff = 20 + jl + 8, binLen = src.readUInt32LE(20 + jl), BIN = src.slice(binOff, binOff + binLen);
const prim = J.meshes[0].primitives[0];
const PA = J.accessors[prim.attributes.POSITION], PV = J.bufferViews[PA.bufferView];
const po = (PV.byteOffset || 0) + (PA.byteOffset || 0), ps = PV.byteStride || 12, nv = PA.count;
const pos = new Float32Array(nv * 3); for (let i = 0; i < nv; i++) for (let k = 0; k < 3; k++) pos[i * 3 + k] = BIN.readFloatLE(po + i * ps + k * 4);
const IA = J.accessors[prim.indices], IV = J.bufferViews[IA.bufferView];
const isz = { 5121: 1, 5123: 2, 5125: 4 }[IA.componentType], io = (IV.byteOffset || 0) + (IA.byteOffset || 0);
const rd = isz === 4 ? o => BIN.readUInt32LE(o) : isz === 2 ? o => BIN.readUInt16LE(o) : o => BIN.readUInt8(o);
let tris = []; for (let i = 0; i < IA.count; i += 3) tris.push([rd(io + i * isz), rd(io + (i + 1) * isz), rd(io + (i + 2) * isz)]);
const X = v => pos[v * 3], Y = v => pos[v * 3 + 1], Z = v => pos[v * 3 + 2];
const D = (a, b) => Math.hypot(X(a) - X(b), Y(a) - Y(b), Z(a) - Z(b));
// weld map (Tripo meshes split vertices at UV seams): topology works on welded ids
const wk = v => Math.round(X(v) * 1e4) + ',' + Math.round(Y(v) * 1e4) + ',' + Math.round(Z(v) * 1e4);
const wmap = new Map(), W = new Int32Array(nv); for (let v = 0; v < nv; v++) { const k = wk(v); if (!wmap.has(k)) wmap.set(k, v); W[v] = wmap.get(k); }
const C = +process.env.TH || 0.05, X0 = 0.122;
const bottom = ax => ax >= 0.22 ? 0.232 : 0.17 + (ax - X0) / (0.22 - X0) * 0.062;
const region = (cx, cy) => cy < 0.31 && cy > -0.3 && cx > 0.05;
let alive = tris.map(() => true), k1 = 0, k2 = 0;
tris.forEach((t, i) => {
  const e = Math.max(D(t[0], t[1]), D(t[1], t[2]), D(t[2], t[0]));
  const cx = Math.abs((X(t[0]) + X(t[1]) + X(t[2])) / 3), cy = (Y(t[0]) + Y(t[1]) + Y(t[2])) / 3;
  const outer = Math.max(...t.map(v => Math.abs(X(v))));
  if (e > C && cy < 0.3 && cy > -0.25 && outer > 0.1) { alive[i] = false; k1++; return; }
  if (cx > X0 && cy < bottom(cx) - 0.002 && cy > -0.25) { alive[i] = false; k2++; }
});
console.log('tris', tris.length, 'long', k1, 'under-sleeve', k2);
const ekey = (a, b) => a < b ? a + '_' + b : b + '_' + a;
function edgeCount() { const m = new Map(); tris.forEach((t, i) => { if (!alive[i]) return; for (let k = 0; k < 3; k++) { const a = W[t[k]], b = W[t[(k + 1) % 3]], key = ekey(a, b); m.set(key, (m.get(key) || 0) + 1); } }); return m; }
// 2) peel
let peeled = 0;
for (let it = 0; it < +(process.env.PEEL || 6); it++) {
  const m = edgeCount(); let n = 0;
  tris.forEach((t, i) => {
    if (!alive[i]) return;
    const cx = Math.abs((X(t[0]) + X(t[1]) + X(t[2])) / 3), cy = (Y(t[0]) + Y(t[1]) + Y(t[2])) / 3;
    if (!region(cx, cy)) return;
    let open = 0; for (let k = 0; k < 3; k++) if (m.get(ekey(W[t[k]], W[t[(k + 1) % 3]])) === 1) open++;
    if (open >= 2) { alive[i] = false; n++; }
  });
  peeled += n; if (!n) break;
}
console.log('peeled', peeled);
// 3) open loops (directed boundary edges in welded ids, keep a representative real vertex per welded id)
const m = edgeCount(), next = new Map();
tris.forEach((t, i) => { if (!alive[i]) return; for (let k = 0; k < 3; k++) { const a = W[t[k]], b = W[t[(k + 1) % 3]]; if (m.get(ekey(a, b)) === 1) next.set(a, b); } });
const used = new Set(), loops = [];
for (const s of next.keys()) {
  if (used.has(s)) continue; const L = []; let v = s, guard = 0;
  while (!used.has(v) && next.has(v) && guard++ < 100000) { used.add(v); L.push(v); v = next.get(v); }
  if (v === s && L.length >= 3) loops.push(L);
}
const newTris = []; let filled = 0, skipped = [];
for (const L of loops) {
  const cx = Math.abs(L.reduce((s, v) => s + X(v), 0) / L.length), cy = L.reduce((s, v) => s + Y(v), 0) / L.length;
  if (!region(cx, cy) || L.length > 3000) { skipped.push(L.length + '@' + cy.toFixed(2) + ',' + cx.toFixed(2)); continue; }
  const poly = L.slice();
  while (poly.length > 3) {
    let best = -1, bd = 1e9;
    for (let i = 0; i < poly.length; i++) { const a = poly[(i - 1 + poly.length) % poly.length], c = poly[(i + 1) % poly.length]; const d = D(a, c); if (d < bd) { bd = d; best = i; } }
    const a = poly[(best - 1 + poly.length) % poly.length], b = poly[best], c = poly[(best + 1) % poly.length];
    newTris.push([c, b, a]); poly.splice(best, 1);
  }
  newTris.push([poly[2], poly[1], poly[0]]);
  filled++;
}
console.log('loops', loops.length, 'filled', filled, 'new tris', newTris.length, 'skipped', skipped.slice(0, 8).join(' '));
// 4) 切口 / 补面一带做拉普拉斯平滑：锯齿边、翘出来的小鳍压平（按焊接后的顶点算，所有拆分副本一起移动）
{
  const nb = new Map(), addN = (a, b) => { if (!nb.has(a)) nb.set(a, new Set()); nb.get(a).add(b); };
  const allT = tris.filter((t, i) => alive[i]).concat(newTris);
  for (const t of allT) for (let k = 0; k < 3; k++) { const a = W[t[k]], b = W[t[(k + 1) % 3]]; addN(a, b); addN(b, a); }
  let R = new Set(); for (const L of loops) { const cx = Math.abs(L.reduce((s, v) => s + X(v), 0) / L.length), cy = L.reduce((s, v) => s + Y(v), 0) / L.length; if (region(cx, cy) && L.length <= 3000) for (const v of L) R.add(v); }
  for (let ring = 0; ring < 3; ring++) { const n2 = new Set(R); for (const v of R) for (const u of nb.get(v) || []) n2.add(u); R = n2; }
  const copies = new Map(); for (let v = 0; v < nv; v++) { const w = W[v]; if (R.has(w)) { if (!copies.has(w)) copies.set(w, []); copies.get(w).push(v); } }
  for (let it = 0; it < +(process.env.SMOOTH || 8); it++) {
    const upd = [];
    for (const w of R) { const ns = nb.get(w); if (!ns || !ns.size) continue; let sx = 0, sy = 0, sz = 0; for (const u of ns) { sx += X(u); sy += Y(u); sz += Z(u); } const n = ns.size; upd.push([w, X(w) + (sx / n - X(w)) * 0.5, Y(w) + (sy / n - Y(w)) * 0.5, Z(w) + (sz / n - Z(w)) * 0.5]); }
    for (const [w, x, y, z] of upd) for (const v of copies.get(w) || [w]) { pos[v * 3] = x; pos[v * 3 + 1] = y; pos[v * 3 + 2] = z; }
  }
  for (const vs of copies.values()) for (const v of vs) for (let k = 0; k < 3; k++) BIN.writeFloatLE(pos[v * 3 + k], po + v * ps + k * 4);
  console.log('smoothed verts', R.size);
}
// rebuild index buffer (uint32) appended to the BIN
const final = []; tris.forEach((t, i) => { if (alive[i]) final.push(...t); }); for (const t of newTris) { final.push(...t); final.push(t[2], t[1], t[0]); }   // 补面两面都有（不用猜绕序）
const ib = Buffer.alloc(final.length * 4); final.forEach((v, i) => ib.writeUInt32LE(v, i * 4));
const pad = b => { const p = (4 - (b.length % 4)) % 4; return p ? Buffer.concat([b, Buffer.alloc(p)]) : b; };
const newBin = pad(Buffer.concat([pad(BIN), ib]));
const bvIndex = J.bufferViews.length;
J.bufferViews.push({ buffer: 0, byteOffset: pad(BIN).length, byteLength: ib.length, target: 34963 });
J.accessors.push({ bufferView: bvIndex, componentType: 5125, count: final.length, type: 'SCALAR' });
prim.indices = J.accessors.length - 1;
J.buffers[0].byteLength = newBin.length;
const js = pad(Buffer.from(JSON.stringify(J), 'utf8')); for (let i = js.length - 1; i >= 0 && js[i] === 0; i--) js[i] = 0x20;
const out = Buffer.alloc(12 + 8 + js.length + 8 + newBin.length);
out.writeUInt32LE(0x46546C67, 0); out.writeUInt32LE(2, 4); out.writeUInt32LE(out.length, 8);
out.writeUInt32LE(js.length, 12); out.writeUInt32LE(0x4E4F534A, 16); js.copy(out, 20);
out.writeUInt32LE(newBin.length, 20 + js.length); out.writeUInt32LE(0x004E4942, 24 + js.length); newBin.copy(out, 28 + js.length);
fs.writeFileSync(OUT, out);
console.log('wrote', OUT, 'tris', final.length / 3, 'bytes', out.length);
