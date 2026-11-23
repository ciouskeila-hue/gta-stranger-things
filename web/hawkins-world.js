// ===========================================================================
//  HAWKINS WORLD - builds the 3D overworld from hawkins-map.js
//
//    roads      ribbon meshes along the map polylines (asphalt / concrete /
//               gravel / dirt), painted centre and edge lines, cul-de-sacs
//    ground     sidewalks + curbs downtown, parking lots with stalls, decks,
//               the pool, the pond and the flooded quarry
//    buildings  the procedural town comes from game.js buildCity (bodies);
//               this file adds the parts that make them read as buildings:
//               doors, porches, garage doors, storefront glass, awnings,
//               signs, steeple, clock tower
//    landmarks  Wheeler / Byers / police / lab / school / Melvald's / Benny's
//               / library / Harrington / Hopper's trailer get their own group:
//               a procedural stand-in until a hand-built GLB appears in
//               assets/town/manifest.json, which then replaces it in place
//    props      80s cars, mailboxes, utility poles with sagging wires, street
//               lamps, lab fence, signs, goal posts, bleachers, Castle Byers...
//    far woods  one draw call of crossed-card trees with a dithered near fade,
//               so the forest reads to the horizon past the instanced trees
//
//  Static geometry is merged per material into 160 m chunks, so a frame
//  draws a few dozen meshes and the far chunks are frustum culled.
// ===========================================================================
import * as THREE from './vendor/three.module.min.js';
import { GLTFLoader } from './vendor/addons/loaders/GLTFLoader.js';
import * as HM from './hawkins-map.js';

const CHUNK = 160;
const TILE_M = 3.6;

// ---------------------------------------------------------------- geometry accumulation
class Acc {
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; }
  add(geo, m, color) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv;
    const nm = new THREE.Matrix3().getNormalMatrix(m);
    const v = new THREE.Vector3();
    const col = color || WHITE;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m); this.p.push(v.x, v.y, v.z);
      v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); this.n.push(v.x, v.y, v.z);
      if (u) this.u.push(u.getX(i), u.getY(i)); else this.u.push(0, 0);
      this.c.push(col.r, col.g, col.b);
    }
  }
  get empty() { return this.p.length === 0; }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}
const WHITE = new THREE.Color(1, 1, 1);
const C = hex => new THREE.Color(hex);
const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), S1 = new THREE.Vector3(1, 1, 1), V = new THREE.Vector3(), E = new THREE.Euler();
function mat(x, y, z, ry = 0, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0) {
  E.set(rx, ry, rz, 'YXZ'); Q.setFromEuler(E); V.set(x, y, z);
  return new THREE.Matrix4().compose(V, Q, new THREE.Vector3(sx, sy, sz));
}
// box with real-metre UVs (TILE_M per texture repeat)
function boxUV(w, h, d, t = TILE_M) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) {
    const i = f * 4 + k;
    uv.setXY(i, uv.getX(i) * dims[f][0] / t, uv.getY(i) * dims[f][1] / t);
  }
  return g;
}
const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
const UNIT_CYL = new THREE.CylinderGeometry(0.5, 0.5, 1, 10, 1);
const UNIT_CYL6 = new THREE.CylinderGeometry(0.5, 0.5, 1, 6, 1);
const UNIT_CONE4 = new THREE.ConeGeometry(0.7071, 1, 4, 1).rotateY(Math.PI / 4);
const UNIT_PLANE = new THREE.PlaneGeometry(1, 1);
const UNIT_SPH = new THREE.SphereGeometry(0.5, 10, 7);

// gable roof (ridge along the longer side), UVs in metres
function gableGeo(w, d, rise) {
  const hw = w / 2, hd = d / 2, pos = [], nrm = [], uv = [], K = 1 / TILE_M;
  const alongX = w >= d;
  const tri = (a, b, c, ua, ub, uc, n) => { pos.push(...a, ...b, ...c); for (let i = 0; i < 3; i++) nrm.push(...n); uv.push(...ua, ...ub, ...uc); };
  if (alongX) {
    const sl = Math.hypot(hd, rise), L = w * K, R = sl * K;
    const nF = [0, hd / sl, rise / sl], nB = [0, hd / sl, -rise / sl];
    tri([-hw, 0, hd], [hw, 0, hd], [hw, rise, 0], [0, 0], [L, 0], [L, R], nF);
    tri([-hw, 0, hd], [hw, rise, 0], [-hw, rise, 0], [0, 0], [L, R], [0, R], nF);
    tri([hw, 0, -hd], [-hw, 0, -hd], [-hw, rise, 0], [0, 0], [L, 0], [L, R], nB);
    tri([hw, 0, -hd], [-hw, rise, 0], [hw, rise, 0], [0, 0], [L, R], [0, R], nB);
  } else {
    const sl = Math.hypot(hw, rise), L = d * K, R = sl * K;
    const nR = [rise / sl, hw / sl, 0], nL = [-rise / sl, hw / sl, 0];
    tri([hw, 0, hd], [hw, 0, -hd], [0, rise, -hd], [0, 0], [L, 0], [L, R], nR);
    tri([hw, 0, hd], [0, rise, -hd], [0, rise, hd], [0, 0], [L, R], [0, R], nR);
    tri([-hw, 0, -hd], [-hw, 0, hd], [0, rise, hd], [0, 0], [L, 0], [L, R], nL);
    tri([-hw, 0, -hd], [0, rise, hd], [0, rise, -hd], [0, 0], [L, R], [0, R], nL);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}
function gableEndsGeo(w, d, rise) {
  const hw = w / 2, hd = d / 2, pos = [], nrm = [], uv = [], K = 1 / TILE_M;
  const tri = (a, b, c, n, ax) => { pos.push(...a, ...b, ...c); for (let i = 0; i < 3; i++) nrm.push(...n); for (const p of [a, b, c]) uv.push(p[ax] * K, p[1] * K); };
  if (w >= d) { tri([hw, 0, hd], [hw, 0, -hd], [hw, rise, 0], [1, 0, 0], 2); tri([-hw, 0, -hd], [-hw, 0, hd], [-hw, rise, 0], [-1, 0, 0], 2); }
  else { tri([-hw, 0, hd], [hw, 0, hd], [0, rise, hd], [0, 0, 1], 0); tri([hw, 0, -hd], [-hw, 0, -hd], [0, rise, -hd], [0, 0, -1], 0); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

// ---------------------------------------------------------------- canvas textures
function canvasTex(w, h, draw, { repeat = true, srgb = true, aniso = 8 } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso;
  return t;
}
function speckle(g, w, h, base, n, lo, hi, a = 0.5) {
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  for (let i = 0; i < n; i++) {
    const v = lo + Math.random() * (hi - lo);
    g.fillStyle = `rgba(${v | 0},${(v * 0.98) | 0},${(v * 0.94) | 0},${a * Math.random()})`;
    g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1 + Math.random() * 2);
  }
}
const TEX = {};
function textures() {
  if (TEX.asphalt) return TEX;
  TEX.asphalt = canvasTex(256, 256, (g, w, h) => {
    speckle(g, w, h, '#3b3d40', 6000, 30, 90);
    g.strokeStyle = 'rgba(0,0,0,.32)'; g.lineWidth = 1;
    for (let i = 0; i < 9; i++) { g.beginPath(); let x = Math.random() * w, y = Math.random() * h; g.moveTo(x, y); for (let k = 0; k < 6; k++) { x += (Math.random() - 0.5) * 50; y += (Math.random() - 0.5) * 50; g.lineTo(x, y); } g.stroke(); }
    for (let i = 0; i < 14; i++) { g.fillStyle = `rgba(20,20,22,${0.08 + Math.random() * 0.1})`; g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, 10 + Math.random() * 30, 6 + Math.random() * 16, Math.random() * 3, 0, 6.3); g.fill(); }
  });
  TEX.concrete = canvasTex(256, 256, (g, w, h) => {
    speckle(g, w, h, '#a19e95', 4000, 120, 190, 0.35);
    g.strokeStyle = 'rgba(60,58,52,.45)'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, 1); g.lineTo(w, 1); g.moveTo(1, 0); g.lineTo(1, h); g.stroke();
  });
  TEX.gravel = canvasTex(256, 256, (g, w, h) => { speckle(g, w, h, '#857b66', 9000, 70, 200, 0.7); });
  TEX.dirt = canvasTex(256, 256, (g, w, h) => {
    speckle(g, w, h, '#6b563c', 5000, 50, 150, 0.45);
    for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(40,30,18,${Math.random() * 0.25})`; g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, 6 + Math.random() * 20, 4 + Math.random() * 10, Math.random() * 3, 0, 6.3); g.fill(); }
  });
  TEX.chain = canvasTex(64, 64, (g, w, h) => {
    g.clearRect(0, 0, w, h); g.strokeStyle = 'rgba(170,172,168,1)'; g.lineWidth = 2.2;
    g.beginPath(); g.moveTo(0, 0); g.lineTo(w, h); g.moveTo(w, 0); g.lineTo(0, h); g.moveTo(-w / 2, h / 2); g.lineTo(w / 2, -h / 2); g.moveTo(w / 2, h * 1.5); g.lineTo(w * 1.5, h / 2); g.stroke();
  });
  TEX.trees = canvasTex(512, 256, drawTreeAtlas, { repeat: false });
  return TEX;
}
function drawTreeAtlas(g) {
  g.clearRect(0, 0, 512, 256);
  const conifer = (ox, dark) => {
    g.fillStyle = '#3a2c20'; g.fillRect(ox + 60, 200, 8, 56);
    for (let k = 0; k < 7; k++) {
      const y = 20 + k * 27, hw = 14 + k * 7.5;
      g.fillStyle = dark ? `rgb(${24 + k * 2},${44 + k * 3},${30 + k})` : `rgb(${34 + k * 2},${58 + k * 3},${34 + k})`;
      g.beginPath(); g.moveTo(ox + 64, y - 18); g.lineTo(ox + 64 + hw, y + 30); g.lineTo(ox + 64 - hw, y + 30); g.closePath(); g.fill();
    }
  };
  const decid = (ox, cols) => {
    g.fillStyle = '#3b2e22'; g.fillRect(ox + 59, 140, 10, 116);
    g.strokeStyle = '#3b2e22'; g.lineWidth = 4;
    g.beginPath(); g.moveTo(ox + 64, 170); g.lineTo(ox + 36, 110); g.moveTo(ox + 64, 160); g.lineTo(ox + 96, 104); g.stroke();
    for (let i = 0; i < 90; i++) {
      const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * 52;
      g.fillStyle = cols[i % cols.length];
      g.beginPath(); g.arc(ox + 64 + Math.cos(a) * r, 92 + Math.sin(a) * r * 0.9, 9 + Math.random() * 9, 0, 6.283); g.fill();
    }
  };
  conifer(0, true); conifer(128, false);
  decid(256, ['#6b5a2e', '#7a6a34', '#5a5a2c', '#8a6a30', '#4e5228']);
  decid(384, ['#7e4e26', '#94602a', '#6a4a2a', '#a8782e', '#5a4826']);
}

// ---------------------------------------------------------------- signs atlas
function makeSignAtlas(list) {
  const cols = 2, cw = 512, ch = 64;
  const rows = Math.ceil(list.length / cols);
  const H = 64 * Math.max(1, rows);
  const index = new Map();
  const tex = canvasTex(cols * cw, THREE.MathUtils.ceilPowerOfTwo(H), (g) => {
    list.forEach((s, i) => {
      const x = (i % cols) * cw, y = Math.floor(i / cols) * ch;
      g.fillStyle = s.bg || '#f1ead8'; g.fillRect(x, y, cw, ch);
      g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 4; g.strokeRect(x + 2, y + 2, cw - 4, ch - 4);
      g.fillStyle = s.fg || '#2a1e18';
      let size = 40;
      g.font = `bold ${size}px ${s.font || 'Georgia, "Times New Roman", serif'}`;
      while (g.measureText(s.text).width > cw - 30 && size > 14) { size -= 2; g.font = `bold ${size}px ${s.font || 'Georgia, serif'}`; }
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(s.text, x + cw / 2, y + ch / 2 + 2);
      index.set(s.key, i);
    });
  }, { repeat: false });
  tex.userData = { cols, rows: tex.image.height / ch, index };
  return tex;
}
function signUV(tex, key) {
  const { cols, rows, index } = tex.userData;
  const i = index.get(key) ?? 0;
  const u0 = (i % cols) / cols, u1 = u0 + 1 / cols;
  const r = Math.floor(i / cols);
  const v1 = 1 - r / rows, v0 = v1 - 1 / rows;
  return [u0, v0, u1, v1];
}
function signPlane(tex, key) {
  const g = UNIT_PLANE.clone();
  const [u0, v0, u1, v1] = signUV(tex, key);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) ? u1 : u0, uv.getY(i) ? v1 : v0);
  return g;
}

// ---------------------------------------------------------------- car models
const CAR_COLORS = ['#6a1f24', '#22304e', '#c8b894', '#5a3a26', '#2f4a32', '#7f8f9c', '#e6e2d6', '#b08a2c',
  '#3a3a3c', '#a88456', '#eeeeea', '#5e1a22', '#b09048', '#1e2022', '#2a2c30'];
function carGeo(model) {
  const acc = new Acc();
  const body = WHITE, glass = C('#1b2328'), tyre = C('#151515'), chrome = C('#b8b8b4'), red = C('#8a1a14'), lamp = C('#e8e4c8');
  const box = (w, h, d, x, y, z, col) => acc.add(UNIT_BOX, mat(x, y, z, 0, w, h, d), col);
  const wheel = (x, z, r = 0.33) => acc.add(UNIT_CYL, mat(x, r, z, 0, r * 2, 0.22, r * 2, 0, Math.PI / 2), tyre);
  let L = 4.9, Wd = 1.82;
  if (model === 'bus') {
    L = 11; Wd = 2.45;
    box(Wd, 2.3, L, 0, 1.75, 0, body); box(Wd + 0.02, 0.8, L - 2.6, 0, 2.3, 0.6, glass); box(Wd + 0.04, 0.12, L, 0, 1.3, 0, C('#1a1a1a'));
    box(Wd * 0.9, 0.6, 1.8, 0, 0.95, -L / 2 - 0.5, body); box(Wd * 0.85, 0.55, 0.06, 0, 1.75, -L / 2 - 0.02, glass);
    for (const z of [-3.6, 3.4]) { wheel(-Wd / 2 + 0.1, z, 0.5); wheel(Wd / 2 - 0.1, z, 0.5); }
    return { geo: acc.build(), L: L + 1.4, W: Wd };
  }
  if (model === 'pinto') { L = 4.2; Wd = 1.7; }
  if (model === 'bmw') { L = 4.4; Wd = 1.66; }
  if (model === 'van') { L = 4.9; Wd = 1.95; }
  if (model === 'blazer') { L = 4.7; Wd = 1.95; }
  const tall = model === 'blazer' || model === 'van' ? 0.25 : 0;
  box(Wd, 0.6 + tall, L, 0, 0.62 + tall / 2, 0, body);                         // lower body
  box(Wd + 0.04, 0.12, L + 0.06, 0, 0.42, 0, chrome);                          // bumper band
  box(Wd * 0.7, 0.1, 0.05, 0, 0.75 + tall / 2, L / 2 + 0.01, chrome);           // grille
  for (const s of [-1, 1]) {
    box(0.32, 0.14, 0.05, s * (Wd / 2 - 0.25), 0.78 + tall / 2, L / 2 + 0.02, lamp);
    box(0.32, 0.14, 0.05, s * (Wd / 2 - 0.25), 0.78 + tall / 2, -L / 2 - 0.02, red);
  }
  const top = 0.92 + tall;
  if (model === 'truck') {
    box(Wd * 0.92, 0.55, 1.5, 0, top + 0.27, 0.55, glass); box(Wd * 0.94, 0.06, 1.6, 0, top + 0.56, 0.55, body);
    box(0.08, 0.4, 2.0, -Wd / 2 + 0.04, top + 0.2, -1.2, body); box(0.08, 0.4, 2.0, Wd / 2 - 0.04, top + 0.2, -1.2, body); box(Wd, 0.4, 0.08, 0, top + 0.2, -2.2, body);
  } else if (model === 'van') {
    box(Wd * 0.98, 0.95, L * 0.8, 0, top + 0.47, -0.35, body); box(Wd + 0.01, 0.45, L * 0.5, 0, top + 0.55, 0.2, glass);
    box(Wd * 0.9, 0.5, 0.06, 0, top + 0.4, L * 0.4 - 0.35 + 0.02, glass);
  } else {
    const back = model === 'wagon' || model === 'blazer' ? 0.75 : model === 'pinto' ? 0.62 : 0.5;
    const len = L * back, off = model === 'wagon' || model === 'blazer' ? -L * 0.1 : -L * 0.06;
    box(Wd * 0.9, 0.5, len, 0, top + 0.25, off, glass);
    box(Wd * 0.92, 0.06, len + 0.06, 0, top + 0.52, off, model === 'blazer' ? C('#efe9dc') : body);
    for (const s of [-1, 1]) box(0.06, 0.5, 0.1, s * Wd * 0.45, top + 0.25, off + len / 2 - 0.05, body);
  }
  const wz = L / 2 - 0.85;
  for (const z of [-wz, wz]) { wheel(-Wd / 2 + 0.08, z); wheel(Wd / 2 - 0.08, z); }
  return { geo: acc.build(), L, W: Wd };
}

// ---------------------------------------------------------------- main builder
export function buildHawkins(scene, opts) {
  const { renderer, surfaceY = () => 0, coarse = false, wallSurface, roofSurface, buildingRoot } = opts;
  const T = textures();
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  for (const k of ['asphalt', 'concrete', 'gravel', 'dirt']) T[k].anisotropy = aniso;
  const root = new THREE.Group(); root.name = 'Hawkins layout'; scene.add(root);
  const colliders = [];
  const collide = (x0, z0, x1, z1, h, y = 0) => colliders.push({ minX: Math.min(x0, x1), maxX: Math.max(x0, x1), minZ: Math.min(z0, z1), maxZ: Math.max(z0, z1), h, y });
  const collideRot = (x, z, L, Wd, rot, h, y = 0) => {
    const c = Math.abs(Math.cos(rot)), s = Math.abs(Math.sin(rot));
    const hx = (Wd * c + L * s) / 2, hz = (Wd * s + L * c) / 2;
    collide(x - hx, z - hz, x + hx, z + hz, h, y);
  };

  // ---- materials ----
  const decal = (map, order, color = 0xffffff) => {
    const m = new THREE.MeshStandardMaterial({ map, color, roughness: 0.95, metalness: 0, vertexColors: true,
      polygonOffset: true, polygonOffsetFactor: -2 - order, polygonOffsetUnits: -4 - order * 2, depthWrite: false });
    m.userData.order = order;
    return m;
  };
  const MAT = {
    dirt: decal(T.dirt, 1), gravel: decal(T.gravel, 2), asphalt: decal(T.asphalt, 3), concrete: decal(T.concrete, 4),
    line: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -16, depthWrite: false }),
    paint: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.02 }),
    gloss: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.35 }),
    glass: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.12, metalness: 0.55 }),
    walk: new THREE.MeshStandardMaterial({ map: T.concrete, vertexColors: true, roughness: 0.92 }),
    chain: new THREE.MeshStandardMaterial({ map: T.chain, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.5, metalness: 0.6, color: 0xbfc2c0 }),
    water: new THREE.MeshStandardMaterial({ color: 0x1a2a2c, roughness: 0.22, metalness: 0.0, transparent: true, opacity: 0.95 }),
    pool: new THREE.MeshStandardMaterial({ color: 0x3f8aa0, roughness: 0.05, metalness: 0.1 }),
  };
  MAT.line.userData.order = 8;

  // ---- chunked accumulators ----
  const accs = new Map();
  const acc = (key, x, z) => {
    const k = `${key}|${Math.floor(x / CHUNK)},${Math.floor(z / CHUNK)}`;
    let a = accs.get(k);
    if (!a) { a = new Acc(); a.key = key; accs.set(k, a); }
    return a;
  };

  // ---------------------------------------------------------------- roads
  const decalY = 0.025;
  function ribbon(pts, w, key, y0, uvScale, colour, closed) {
    // subdivide so the ribbon follows the terrain
    const P = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
      const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 6));
      for (let k = 0; k < n; k++) P.push([ax + (bx - ax) * k / n, az + (bz - az) * k / n]);
    }
    P.push(pts[pts.length - 1]);
    const hw = w / 2;
    for (let i = 0; i < P.length - 1; i++) {
      const [ax, az] = P[i], [bx, bz] = P[i + 1];
      const dir = (j) => {
        const a = P[Math.max(0, j - 1)], b = P[Math.min(P.length - 1, j + 1)];
        const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
        return [-dz / l, dx / l];
      };
      const [nax, naz] = dir(i), [nbx, nbz] = dir(i + 1);
      const a = acc(key, ax, az);
      const q = [
        [ax + nax * hw, az + naz * hw], [ax - nax * hw, az - naz * hw],
        [bx - nbx * hw, bz - nbz * hw], [bx + nbx * hw, bz + nbz * hw],
      ];
      pushQuad(a, q, y0, uvScale, colour);
    }
  }
  function pushQuad(a, q, y0, uvScale = 0.125, colour = WHITE) {
    const ys = q.map(([x, z]) => surfaceY(x, z) + y0);
    const tri = [0, 2, 1, 0, 3, 2];
    for (const i of tri) {
      a.p.push(q[i][0], ys[i], q[i][1]); a.n.push(0, 1, 0);
      a.u.push(q[i][0] * uvScale, q[i][1] * uvScale); a.c.push(colour.r, colour.g, colour.b);
    }
  }
  function disc(key, x, z, r, y0, colour = WHITE) {
    const a = acc(key, x, z), n = 24;
    for (let i = 0; i < n; i++) {
      const a0 = i / n * Math.PI * 2, a1 = (i + 1) / n * Math.PI * 2;
      const pts = [[x, z], [x + Math.cos(a1) * r, z + Math.sin(a1) * r], [x + Math.cos(a0) * r, z + Math.sin(a0) * r]];
      for (const [px, pz] of pts) { a.p.push(px, surfaceY(px, pz) + y0, pz); a.n.push(0, 1, 0); a.u.push(px * 0.125, pz * 0.125); a.c.push(colour.r, colour.g, colour.b); }
    }
  }
  const surfKey = { asphalt: 'asphalt', concrete: 'concrete', gravel: 'gravel', dirt: 'dirt' };
  const yellow = C('#d4a63a'), whiteLine = C('#e6e4da');
  const centrePts = HM.ROADS.filter(r => r.kind !== 'trail');
  const nearOtherRoad = (x, z, self, pad) => centrePts.some(r => r !== self && ['main', 'street', 'county', 'highway'].includes(r.kind) && HM.roadDist(x, z, q => q === r).d < pad);
  for (const r of HM.ROADS) {
    const kind = HM.ROAD_KINDS[r.kind];
    if (r.kind === 'trail') continue;
    const w = HM.roadWidth(r);
    ribbon(r.pts, w, surfKey[kind.surf], decalY, 0.125);
    if (r.bulb) disc(surfKey[kind.surf], r.bulb[0], r.bulb[1], r.bulb[2], decalY);
    // painted lines
    if (kind.centre || kind.edges) {
      for (let i = 0; i < r.pts.length - 1; i++) {
        const [ax, az] = r.pts[i], [bx, bz] = r.pts[i + 1];
        const len = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / len, uz = (bz - az) / len, nx = -uz, nz = ux;
        const step = 3;
        for (let s = 0; s < len; s += step) {
          const x = ax + ux * s, z = az + uz * s;
          if (nearOtherRoad(x, z, r, 2.5)) continue;
          const seg = (off, l, col, wd) => {
            const cx = x + nx * off, cz = z + nz * off, e = Math.min(l, len - s);
            pushQuad(acc('line', cx, cz), [[cx + nx * wd, cz + nz * wd], [cx - nx * wd, cz - nz * wd], [cx - nx * wd + ux * e, cz - nz * wd + uz * e], [cx + nx * wd + ux * e, cz + nz * wd + uz * e]], decalY + 0.004, 0.125, col);
          };
          if (r.kind === 'main') { seg(-0.16, step, yellow, 0.06); seg(0.16, step, yellow, 0.06); }
          else if (kind.centre && (Math.floor(s / step) % 3 === 0)) seg(0, step, yellow, 0.06);
          if (kind.edges && r.kind !== 'main') { seg(w / 2 - 0.35, step, whiteLine, 0.06); seg(-(w / 2 - 0.35), step, whiteLine, 0.06); }
        }
      }
    }
  }
  // driveways and front walks (concrete)
  for (const dv of HM.DRIVES) {
    const z0 = Math.min(dv.z0, dv.z1), z1 = Math.max(dv.z0, dv.z1);
    pushQuad(acc('concrete', dv.x, z0), [[dv.x - dv.w / 2, z0], [dv.x + dv.w / 2, z0], [dv.x + dv.w / 2, z1], [dv.x - dv.w / 2, z1]], decalY + 0.002, 0.25);
  }
  for (const wk of HM.WALKS) {
    const z0 = Math.min(wk.z0, wk.z1), z1 = Math.max(wk.z0, wk.z1);
    pushQuad(acc('concrete', wk.x0, z0), [[wk.x0 - 0.6, z0], [wk.x0 + 0.6, z0], [wk.x0 + 0.6, z1], [wk.x0 - 0.6, z1]], decalY + 0.002, 0.4);
  }

  // ---------------------------------------------------------------- areas
  const SIDEWALK_H = 0.15;
  for (const a of HM.AREAS) {
    if (!a.r) continue;
    const [x0, z0, x1, z1] = a.r;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    if (a.k === 'lot') {
      pushQuad(acc('asphalt', cx, cz), [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], decalY + 0.001, 0.125);
      // stalls along the long sides
      const alongX = (x1 - x0) >= (z1 - z0);
      const L = alongX ? x1 - x0 : z1 - z0, Wd = alongX ? z1 - z0 : x1 - x0;
      if (Wd >= 11) for (let s = 1.5; s < L - 1; s += 2.8) for (const side of [0, 1]) {
        const lx = alongX ? x0 + s : (side ? x1 - 5 : x0), lz = alongX ? (side ? z1 - 5 : z0) : z0 + s;
        const q = alongX ? [[lx - 0.06, lz], [lx + 0.06, lz], [lx + 0.06, lz + 5], [lx - 0.06, lz + 5]] : [[lx, lz - 0.06], [lx + 5, lz - 0.06], [lx + 5, lz + 0.06], [lx, lz + 0.06]];
        pushQuad(acc('line', lx, lz), q, decalY + 0.006, 0.125, whiteLine);
      }
    } else if (a.k === 'gravel') {
      pushQuad(acc('gravel', cx, cz), [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], decalY, 0.2);
    } else if (a.k === 'sidewalk') {
      const y = surfaceY(cx, cz);
      acc('walk', cx, cz).add(boxUV(x1 - x0, SIDEWALK_H, z1 - z0, 1.5), mat(cx, y + SIDEWALK_H / 2, cz), C('#d8d4ca'));
    } else if (a.k === 'deck') {
      acc('walk', cx, cz).add(boxUV(x1 - x0, 0.2, z1 - z0, 1.2), mat(cx, surfaceY(cx, cz) + 0.1, cz), C('#cfc6b0'));
    } else if (a.k === 'water' && a.pool) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2), MAT.pool);
      m.position.set(cx, surfaceY(cx, cz) + 0.22, cz); root.add(m);
      collide(x0, z0, x1, z1, 1.3);   // keep people out of the pool (no swimming)
    }
  }
  for (const w of HM.WATERS) {
    const m = new THREE.Mesh(new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2), MAT.water);
    m.scale.set(w.rx, 1, w.rz); m.position.set(w.x, w.y, w.z); m.receiveShadow = true; root.add(m);
  }

  // ---------------------------------------------------------------- signs
  const signList = [];
  const addSign = (key, text, o = {}) => { if (!signList.some(s => s.key === key)) signList.push({ key, text, ...o }); };
  for (const b of HM.BUILDINGS) if (b.sign) addSign(b.id, b.sign.toUpperCase(), {
    bg: b.kind === 'theater' ? '#1d1a18' : b.signColor ? '#f4efe2' : b.kind === 'lab' ? '#e8e8e2' : b.kind === 'school' ? '#e8e2d0' : '#2a2624',
    fg: b.kind === 'theater' ? '#f2c94c' : b.signColor || (b.kind === 'lab' || b.kind === 'school' ? '#1e2a4a' : '#efe6cf'),
  });
  addSign('mirk1', 'CORNWALLIS', { bg: '#1f5a36', fg: '#f2f2ea', font: 'Arial, sans-serif' });
  addSign('mirk2', 'KERLEY', { bg: '#1f5a36', fg: '#f2f2ea', font: 'Arial, sans-serif' });
  addSign('welcome', 'WELCOME TO HAWKINS', { bg: '#2a4a3a', fg: '#efe8d0' });
  addSign('labsign', 'HAWKINS NATIONAL LABORATORY', { bg: '#efefe8', fg: '#1d2a48', font: 'Arial, sans-serif' });
  addSign('labwarn', 'RESTRICTED AREA - NO TRESPASSING', { bg: '#d8c23a', fg: '#151515', font: 'Arial, sans-serif' });
  addSign('benny1', "BENNY'S BURGERS", { bg: '#f1ead8', fg: '#b82b24' });
  addSign('quarry', 'DANGER - KEEP OUT', { bg: '#efe8d8', fg: '#b01e1e', font: 'Arial, sans-serif' });
  addSign('bus', 'SCHOOL BUS', { bg: '#e2b22a', fg: '#111', font: 'Arial, sans-serif' });
  addSign('police', 'POLICE', { bg: '#efefe8', fg: '#1d2a48', font: 'Arial, sans-serif' });
  const signTex = makeSignAtlas(signList);
  MAT.sign = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.6, emissive: 0xffffff, emissiveMap: signTex, emissiveIntensity: 0.12 });
  const putSign = (a, key, x, y, z, rot, w, h) => a.add(signPlane(signTex, key), mat(x, y, z, rot, w, h, 1));

  // ---------------------------------------------------------------- buildings: details
  const landmarkGroups = new Map();
  const doorCol = C('#4a3226'), trim = C('#ece8dc'), dark = C('#2a2522');
  function detailsFor(b, A) {
    // A(key, x, z) returns the accumulator for that material
    const [fx, fz] = HM.FACE_VEC[b.face || 'S'];
    const rot = HM.FACE_ROT[b.face || 'S'];
    const half = fx ? b.w / 2 : b.d / 2, span = fx ? b.d : b.w;
    const y0 = surfaceY(b.x, b.z);
    // point on the facade: along = offset along the facade (local +x when facing +z), out = metres outside
    // facade frame: f = outward normal, r = (fz, -fx) runs left->right seen from outside
    const rx = fz, rz = -fx;
    const at = (along, out) => [b.x + fx * (half + out) + rx * along, b.z + fz * (half + out) + rz * along];
    const put = (key, geo, along, out, y, sx, sy, sz, col) => { const [x, z] = at(along, out); A(key, x, z).add(geo, mat(x, y0 + y, z, rot, sx, sy, sz), col); };
    const door = b.doorOff || 0;
    if (b.kind === 'house' || b.kind === 'trailer') {
      put('paint', UNIT_BOX, door, 0.04, 1.05, 1.0, 2.1, 0.08, doorCol);
      put('paint', UNIT_BOX, door, 0.06, 1.1, 1.24, 2.28, 0.04, trim);
      if (b.porch) {
        const pw = Math.min(span * 0.6, 7), pd = 2.2;
        put('paint', UNIT_BOX, door, pd / 2, 0.15, pw, 0.3, pd, C('#9a958a'));                 // slab
        put('paint', UNIT_BOX, door, pd / 2, 2.62, pw + 0.3, 0.14, pd + 0.2, C(b.roof));          // porch roof
        for (const s of [-1, 1]) put('paint', UNIT_BOX, door + s * (pw / 2 - 0.15), pd - 0.15, 1.4, 0.14, 2.4, 0.14, trim);
      } else {
        put('paint', UNIT_BOX, door, 0.6, 0.12, 1.6, 0.24, 1.2, C('#9a958a'));
      }
    } else if (b.kind === 'garage') {
      put('paint', UNIT_BOX, 0, 0.03, 1.1, Math.min(span - 1.2, 5), 2.15, 0.06, C('#e4e0d4'));
      for (let k = 1; k < 4; k++) put('paint', UNIT_BOX, 0, 0.065, k * 0.54, Math.min(span - 1.2, 5), 0.03, 0.02, C('#b8b4a8'));
    } else if (b.kind === 'shop' || b.kind === 'theater' || b.kind === 'diner') {
      const gw = span - 1.6;
      put('glass', UNIT_BOX, 0, 0.03, 1.55, gw, 2.3, 0.06, C('#2a3034'));
      put('paint', UNIT_BOX, 0, 0.05, 0.3, gw + 0.3, 0.6, 0.1, C('#3a3330'));        // bulkhead
      put('paint', UNIT_BOX, gw * 0.3, 0.07, 1.25, 1.1, 2.3, 0.06, doorCol);
      if (b.awning) {
        const [x, z] = at(0, 0.9);
        A('paint', x, z).add(UNIT_BOX, mat(x, y0 + 3.15, z, rot, gw + 0.4, 0.08, 1.9, 0.32), C(b.awning));
        put('paint', UNIT_BOX, 0, 1.78, 2.8, gw + 0.4, 0.36, 0.04, C(b.awning));
      }
      if (b.sign && b.kind !== 'theater') put('sign', signPlane(signTex, b.id), 0, b.awning ? 0.09 : 0.09, Math.min(b.h - 0.7, 3.95), Math.min(gw, 9), Math.min(gw, 9) / 8, 1);
      if (b.kind === 'theater') {
        const [x, z] = at(0, 1.2);
        A('paint', x, z).add(UNIT_BOX, mat(x, y0 + 3.6, z, rot, span - 3, 1.2, 2.4), C('#2a2220'));      // marquee
        A('glass', x, z).add(UNIT_BOX, mat(x, y0 + 3.6, z, rot, span - 3.1, 0.9, 2.45), C('#e8d8a0'));
        put('sign', signPlane(signTex, b.id), 0, 2.43, 3.6, span - 4, (span - 4) / 8, 1);
        // vertical blade sign
        const [bx, bz] = at(0, 0.8);
        A('paint', bx, bz).add(UNIT_BOX, mat(bx, y0 + 6.5, bz, rot, 0.3, 3.6, 1.2), C('#1d1a18'));
      }
    } else if (b.kind === 'civic' || b.kind === 'school' || b.kind === 'lab') {
      put('glass', UNIT_BOX, door, 0.03, 1.3, 2.6, 2.4, 0.06, C('#262c30'));
      put('paint', UNIT_BOX, door, 0.05, 1.3, 2.9, 2.7, 0.04, trim);
      put('paint', UNIT_BOX, door, 1.4, 3.0, 5.2, 0.3, 3.0, C(b.kind === 'lab' ? '#b8b2a6' : '#d8d2c4'));     // entrance canopy
      for (const s of [-1, 1]) put('paint', UNIT_BOX, door + s * 2.4, 2.7, 1.5, 0.3, 3.0, 0.3, C('#d8d2c4'));
      if (b.sign) put('sign', signPlane(signTex, b.id), door, 0.08, Math.min(b.h - 1, 4.4), Math.min(span * 0.6, 12), Math.min(span * 0.6, 12) / 8, 1);
      if (b.kind === 'school') {
        const [x, z] = at(-14, 8);
        A('paint', x, z).add(UNIT_BOX, mat(x, y0 + 0.6, z, rot, 4.6, 1.2, 0.4), C('#8e543e'));
        A('sign', x, z).add(signPlane(signTex, b.id), mat(x + Math.sin(rot) * 0.21, y0 + 0.75, z + Math.cos(rot) * 0.21, rot, 4.2, 0.55, 1));
      }
    } else if (b.kind === 'church') {
      put('paint', UNIT_BOX, 0, 0.04, 1.3, 1.8, 2.6, 0.08, doorCol);
      const [x, z] = at(0, -2.5);
      A('paint', x, z).add(UNIT_BOX, mat(x, y0 + b.h + 2.4, z, 0, 3.2, 4.8, 3.2), C(b.wall));
      A('paint', x, z).add(UNIT_CONE4, mat(x, y0 + b.h + 4.8 + 3, z, 0, 3.4, 6, 3.4), C('#3a3a3c'));
    } else if (b.kind === 'barn') {
      put('paint', UNIT_BOX, 0, 0.04, 2.0, 4.2, 4.0, 0.08, C('#5e1e18'));
      put('paint', UNIT_BOX, 0, 0.09, 2.0, 4.4, 0.18, 0.04, trim);
    }
    if (b.tower) {
      // the clock tower over the library
      const x = b.x, z = b.z, top = y0 + b.h;
      A('paint', x, z).add(UNIT_BOX, mat(x, top + 3.4, z, 0, 6.2, 6.8, 6.2), C(b.wall));
      A('paint', x, z).add(UNIT_BOX, mat(x, top + 7.1, z, 0, 6.8, 0.6, 6.8), trim);
      A('paint', x, z).add(UNIT_BOX, mat(x, top + 8.8, z, 0, 4.2, 2.8, 4.2), trim);
      A('paint', x, z).add(UNIT_CONE4, mat(x, top + 11.6, z, 0, 5, 2.8, 5), C('#5a6a5e'));
      for (let k = 0; k < 4; k++) {
        const a = k * Math.PI / 2;
        A('paint', x, z).add(UNIT_CYL, mat(x + Math.sin(a) * 3.12, top + 4.6, z + Math.cos(a) * 3.12, a, 2.4, 0.06, 2.4, Math.PI / 2), C('#f2efe6'));
        A('paint', x, z).add(UNIT_BOX, mat(x + Math.sin(a) * 3.17, top + 4.85, z + Math.cos(a) * 3.17, a, 0.08, 0.9, 0.02), dark);
        A('paint', x, z).add(UNIT_BOX, mat(x + Math.sin(a) * 3.17, top + 4.6, z + Math.cos(a) * 3.17, a + 0.0, 0.6, 0.07, 0.02), dark);
      }
      // white columns at the north entrance
      for (let k = -2; k <= 2; k++) A('paint', x, z).add(UNIT_CYL, mat(x + k * 2.2, y0 + 3, b.z - b.d / 2 - 1.6, 0, 0.7, 6, 0.7), trim);
      A('paint', x, z).add(UNIT_BOX, mat(x, y0 + 6.3, b.z - b.d / 2 - 1.6, 0, 11.5, 0.6, 3.2), trim);
    }
  }

  // body for buildings this file owns (landmark stand-ins, silo)
  const wallKind = b => b.kind === 'house' ? (b.worn ? 'batten' : 'clapboard') : b.kind === 'lab' ? 'stucco' : b.kind === 'trailer' ? 'batten' : 'brick';
  function bodyFor(b, A, sink) {
    const y0 = surfaceY(b.x, b.z);
    const wk = wallKind(b);
    const wkey = `wall:${wk}:${b.w > 6.5 ? 2 : 1}`;
    A(wkey, b.x, b.z).add(boxUV(b.w, b.h, b.d), mat(b.x, y0 + b.h / 2, b.z), C(b.wall));
    if (b.kind === 'house' || b.kind === 'garage' || b.kind === 'shed') {
      const rise = Math.min(3.4, Math.max(1.5, Math.min(b.w, b.d) * 0.28));
      A(wkey, b.x, b.z).add(gableEndsGeo(b.w * 0.995, b.d * 0.995, rise), mat(b.x, y0 + b.h, b.z), C(b.wall));
      A('roof:shingle', b.x, b.z).add(gableGeo(b.w * 1.07, b.d * 1.07, rise), mat(b.x, y0 + b.h, b.z), C(b.roof));
      if (b.kind === 'house') A(wkey, b.x, b.z).add(boxUV(0.7, rise + 1.2, 0.7), mat(b.x - b.w * 0.3, y0 + b.h + rise * 0.5, b.z + b.d * 0.1), C('#7a4a3a'));
    } else {
      A('roof:asphalt', b.x, b.z).add(boxUV(b.w, 0.05, b.d), mat(b.x, y0 + b.h + 0.02, b.z), C(b.roof));
      A(wkey, b.x, b.z).add(boxUV(b.w + 0.3, 0.5, b.d + 0.3), mat(b.x, y0 + b.h + 0.2, b.z), C(b.wall).multiplyScalar(0.85));
      if (b.kind === 'lab') {
        // dark window bands on every floor
        for (let f = 0; f < b.floors; f++) for (const s of [-1, 1]) {
          A('glass', b.x, b.z).add(UNIT_BOX, mat(b.x, y0 + 1.6 + f * 3.3, b.z + s * (b.d / 2 + 0.02), 0, b.w - 2, 1.2, 0.04), C('#2a3236'));
          A('glass', b.x, b.z).add(UNIT_BOX, mat(b.x + s * (b.w / 2 + 0.02), y0 + 1.6 + f * 3.3, b.z, 0, 0.04, 1.2, b.d - 2), C('#2a3236'));
        }
      }
    }
    sink.push({ minX: b.x - b.w / 2, maxX: b.x + b.w / 2, minZ: b.z - b.d / 2, maxZ: b.z + b.d / 2, h: b.h, y: 0 });
  }

  const globalA = (key, x, z) => acc(key, x, z);
  for (const b of HM.BUILDINGS) {
    if (b.kind === 'silo') {
      const y0 = surfaceY(b.x, b.z);
      globalA('paint', b.x, b.z).add(UNIT_CYL, mat(b.x, y0 + b.h / 2, b.z, 0, b.w, b.h, b.d), C(b.wall));
      globalA('paint', b.x, b.z).add(UNIT_SPH, mat(b.x, y0 + b.h, b.z, 0, b.w, b.w * 0.7, b.d), C(b.roof));
      collide(b.x - b.w / 2, b.z - b.d / 2, b.x + b.w / 2, b.z + b.d / 2, b.h);
      continue;
    }
    if (b.landmark) {
      const lid = b.landmark.replace('__part', '');
      let L = landmarkGroups.get(lid);
      if (!L) { L = { id: lid, main: null, parts: [], accs: new Map(), colliders: [] }; landmarkGroups.set(lid, L); }
      if (b.landmark.endsWith('__part')) L.parts.push(b); else L.main = b;
      const A = (key) => { let a = L.accs.get(key); if (!a) { a = new Acc(); L.accs.set(key, a); } return a; };
      bodyFor(b, A, L.colliders);
      detailsFor(b, A);
      continue;
    }
    detailsFor(b, globalA);
  }

  // ---------------------------------------------------------------- props
  const carModels = new Map();
  const carGeoOf = m => { if (!carModels.has(m)) carModels.set(m, carGeo(m)); return carModels.get(m); };
  const instCars = new Map();   // model -> [{x,z,rot,color}]
  const loose = [];             // 念力物件：{kind,x,z,rot}
  const mb = C('#3a3d40'), wood = C('#6b5238'), pole = C('#5a4a3a'), green = C('#2e3a32');
  for (const p of HM.PROPS) {
    const y = p.x != null ? surfaceY(p.x, p.z) : 0;
    const A = k => acc(k, p.x, p.z);
    switch (p.t) {
      case 'car': case 'bus': {
        const model = p.t === 'bus' ? 'bus' : p.model || 'sedan';
        const g = carGeoOf(model);
        if (!instCars.has(model)) instCars.set(model, []);
        instCars.get(model).push({ x: p.x, z: p.z, rot: p.rot || 0, color: model === 'bus' ? '#e2b22a' : CAR_COLORS[p.color % CAR_COLORS.length] });
        collideRot(p.x, p.z, g.L, g.W, p.rot || 0, model === 'bus' ? 3 : 1.5);
        break;
      }
      case 'mailbox':   // 念力能举起的散落物件：交给 tk-objects.js（game.js 建）
        loose.push({ kind: 'mailbox', x: p.x, z: p.z, rot: p.rot || 0 });
        break;
      case 'lamp':
        A('paint').add(UNIT_CYL6, mat(p.x, y + 2.2, p.z, 0, 0.14, 4.4, 0.14), green);
        A('paint').add(UNIT_BOX, mat(p.x, y + 4.45, p.z, 0, 0.5, 0.35, 0.5), green);
        A('glass').add(UNIT_BOX, mat(p.x, y + 4.2, p.z, 0, 0.42, 0.25, 0.42), C('#e8e0b8'));
        collide(p.x - 0.12, p.z - 0.12, p.x + 0.12, p.z + 0.12, 4.4);
        break;
      case 'bench':
        loose.push({ kind: 'bench', x: p.x, z: p.z, rot: p.rot || 0 });
        break;
      case 'flag':
        A('paint').add(UNIT_CYL6, mat(p.x, y + 4.5, p.z, 0, 0.1, 9, 0.1), C('#c8c8c4'));
        A('paint').add(UNIT_BOX, mat(p.x + 0.8, y + 8.3, p.z, 0, 1.5, 0.9, 0.02), C('#a8282a'));
        A('paint').add(UNIT_BOX, mat(p.x + 0.4, y + 8.52, p.z + 0.012, 0, 0.7, 0.45, 0.02), C('#24366a'));
        collide(p.x - 0.1, p.z - 0.1, p.x + 0.1, p.z + 0.1, 9);
        break;
      case 'hydrant':
        A('paint').add(UNIT_CYL, mat(p.x, y + 0.35, p.z, 0, 0.28, 0.7, 0.28), C('#b8a02a'));
        break;
      case 'trash':
        loose.push({ kind: 'trash', x: p.x, z: p.z, rot: p.rot || 0 });
        break;
      case 'phone':
        A('paint').add(UNIT_BOX, mat(p.x, y + 1.15, p.z, 0, 0.9, 2.3, 0.9), C('#8a8f94'));
        A('glass').add(UNIT_BOX, mat(p.x, y + 1.3, p.z, 0, 0.92, 1.4, 0.92), C('#2a3034'));
        collide(p.x - 0.45, p.z - 0.45, p.x + 0.45, p.z + 0.45, 2.3);
        break;
      case 'goal':
        for (const s of [-1, 1]) A('paint').add(UNIT_CYL6, mat(p.x, y + 4, p.z + s * 2.8, 0, 0.12, 8, 0.12), C('#e0c83a'));
        A('paint').add(UNIT_CYL6, mat(p.x, y + 3, p.z, 0, 0.12, 5.6, 0.12, Math.PI / 2), C('#e0c83a'));
        A('paint').add(UNIT_CYL6, mat(p.x, y + 1.5, p.z, 0, 0.2, 3, 0.2), C('#e0c83a'));
        break;
      case 'bleachers':
        for (let k = 0; k < 5; k++) A('paint').add(UNIT_BOX, mat(p.x, y + 0.35 + k * 0.45, p.z - k * 0.8, 0, 30, 0.08, 0.5), C('#a8acb0'));
        A('paint').add(UNIT_BOX, mat(p.x, y + 1.0, p.z - 1.6, 0, 30, 2.0, 4.0), C('#5a5e62'));
        collide(p.x - 15, p.z - 3.6, p.x + 15, p.z + 0.4, 2.4);
        break;
      case 'bikerack':
        for (let k = 0; k < 6; k++) A('paint').add(UNIT_BOX, mat(p.x - 2.5 + k, y + 0.4, p.z, 0, 0.05, 0.8, 0.6), C('#8a8a88'));
        break;
      case 'barrier':
        A('paint').add(UNIT_BOX, mat(p.x, y + 1.0, p.z - 4, 0, 0.12, 0.12, 7.6), C('#e8e2d0'));
        for (let k = 0; k < 4; k++) A('paint').add(UNIT_BOX, mat(p.x, y + 1.0, p.z - 1 - k * 2, 0, 0.13, 0.13, 0.8), C('#b82a24'));
        A('paint').add(UNIT_BOX, mat(p.x, y + 0.5, p.z - 4.3, 0, 0.4, 1.0, 0.4), C('#5a5a58'));
        break;
      case 'labsign': case 'welcome': case 'pylon_sign': case 'warn_sign': {
        const key = p.t === 'labsign' ? 'labsign' : p.t === 'welcome' ? 'welcome' : p.t === 'pylon_sign' ? 'benny1' : 'quarry';
        const w = p.t === 'pylon_sign' ? 4.4 : p.t === 'warn_sign' ? 2.2 : 5.2, h = w / 8 * (p.t === 'pylon_sign' ? 2 : 2.4);
        const hy = p.t === 'pylon_sign' ? 5.2 : p.t === 'warn_sign' ? 1.3 : 1.5;
        const rot = p.rot || 0;
        for (const s of [-0.6, 0.6]) A('paint').add(UNIT_BOX, mat(p.x + Math.cos(rot) * s * w * 0.7, y + hy / 2, p.z - Math.sin(rot) * s * w * 0.7, rot, 0.14, hy + h / 2, 0.14), wood);
        A('paint').add(UNIT_BOX, mat(p.x, y + hy + h / 2, p.z, rot, w + 0.2, h + 0.2, 0.12), C('#3a3a38'));
        putSign(A('sign'), key, p.x + Math.sin(rot) * 0.07, y + hy + h / 2, p.z + Math.cos(rot) * 0.07, rot, w, h);
        putSign(A('sign'), key, p.x - Math.sin(rot) * 0.07, y + hy + h / 2, p.z - Math.cos(rot) * 0.07, rot + Math.PI, w, h);
        if (p.t === 'labsign') putSign(A('sign'), 'labwarn', p.x + 6 * Math.cos(rot) + Math.sin(rot) * 0.07, y + 1.6, p.z, rot, 3, 0.38);
        break;
      }
      case 'streetsign':
        A('paint').add(UNIT_CYL6, mat(p.x, y + 1.4, p.z, 0, 0.07, 2.8, 0.07), C('#8a8a88'));
        putSign(A('sign'), 'mirk1', p.x, y + 2.75, p.z, 0.15, 1.1, 0.2);
        putSign(A('sign'), 'mirk1', p.x, y + 2.75, p.z, 0.15 + Math.PI, 1.1, 0.2);
        putSign(A('sign'), 'mirk2', p.x, y + 2.52, p.z, 0.15 + Math.PI / 2, 1.0, 0.18);
        putSign(A('sign'), 'mirk2', p.x, y + 2.52, p.z, 0.15 - Math.PI / 2, 1.0, 0.18);
        break;
      case 'bike': {
        const r = p.rot;
        for (const s of [-0.5, 0.5]) A('paint').add(new THREE.TorusGeometry(0.33, 0.03, 5, 14), mat(p.x + Math.cos(r) * s, y + 0.09, p.z - Math.sin(r) * s, r, 1, 1, 1, -Math.PI / 2), C('#1a1a1a'));
        A('paint').add(UNIT_BOX, mat(p.x, y + 0.1, p.z, r, 0.9, 0.05, 0.05), C('#9a2a24'));
        break;
      }
      case 'castle_byers': {
        // a lean-to fort of branches and boards, a flag on top
        const r = p.rot;
        for (let k = 0; k < 9; k++) {
          const a = r + k * 0.35 - 1.4;
          A('paint').add(UNIT_CYL6, mat(p.x + Math.sin(a) * 1.4, y + 1.1, p.z + Math.cos(a) * 1.4, a, 0.12, 2.4, 0.12, 0.25), wood);
        }
        A('paint').add(UNIT_BOX, mat(p.x, y + 2.25, p.z, r, 3.0, 0.08, 2.6, 0.06), C('#5e4a36'));
        A('paint').add(UNIT_BOX, mat(p.x, y + 2.0, p.z + 1.4, r, 1.4, 0.3, 0.04), C('#d8c8a0'));
        A('paint').add(UNIT_CYL6, mat(p.x, y + 3.0, p.z, 0, 0.04, 1.6, 0.04), wood);
        A('paint').add(UNIT_BOX, mat(p.x + 0.3, y + 3.55, p.z, 0, 0.6, 0.35, 0.02), C('#b02a20'));
        collide(p.x - 1.6, p.z - 1.6, p.x + 1.6, p.z + 1.6, 2.2);
        break;
      }
      case 'culvert':
        A('paint').add(UNIT_BOX, mat(p.x, y + 0.9, p.z - 0.6, 0, 4.2, 1.8, 0.6), C('#8a8780'));
        A('paint').add(new THREE.CylinderGeometry(0.75, 0.75, 1.2, 14, 1, true), mat(p.x, y + 0.8, p.z, 0, 1, 1, 1, Math.PI / 2), C('#4a4844'));
        A('glass').add(UNIT_CYL, mat(p.x, y + 0.8, p.z - 0.25, 0, 1.4, 0.02, 1.4, Math.PI / 2), C('#0a0a0a'));
        collide(p.x - 2.1, p.z - 0.9, p.x + 2.1, p.z - 0.3, 1.8);
        break;
      case 'dish':
        A('paint').add(UNIT_CYL6, mat(p.x, y + 2, p.z, 0, 0.5, 4, 0.5), C('#9a9a96'));
        A('paint').add(new THREE.SphereGeometry(2.4, 14, 6, 0, Math.PI * 2, 0, 1.0), mat(p.x, y + 3.6, p.z, 0.6, 1, 1, 1, -1.0), C('#e6e4de'));
        collide(p.x - 0.5, p.z - 0.5, p.x + 0.5, p.z + 0.5, 4);
        break;
      case 'dock':
        A('paint').add(UNIT_BOX, mat(p.x + 5, y + 0.25, p.z, 0, 10, 0.12, 1.6), wood);
        for (let k = 0; k < 4; k++) A('paint').add(UNIT_CYL6, mat(p.x + 1 + k * 3, y - 0.2, p.z + 0.7, 0, 0.14, 1, 0.14), wood);
        break;
      case 'canopy':
        A('paint').add(UNIT_BOX, mat(p.x, y + 4.4, p.z, 0, 7, 0.6, 14), C('#e8e4da'));
        A('paint').add(UNIT_BOX, mat(p.x, y + 4.4, p.z, 0, 7.05, 0.25, 14.05), C('#b8282a'));
        for (const s of [-1, 1]) A('paint').add(UNIT_BOX, mat(p.x, y + 2.1, p.z + s * 5, 0, 0.35, 4.2, 0.35), C('#e8e4da'));
        collide(p.x - 0.2, p.z - 5.2, p.x + 0.2, p.z - 4.8, 4.2); collide(p.x - 0.2, p.z + 4.8, p.x + 0.2, p.z + 5.2, 4.2);
        break;
      case 'pump':
        A('paint').add(UNIT_BOX, mat(p.x, y + 0.8, p.z, 0, 0.6, 1.6, 0.9), C('#d8d2c2'));
        A('paint').add(UNIT_BOX, mat(p.x, y + 1.3, p.z, 0, 0.62, 0.3, 0.92), C('#b8282a'));
        collide(p.x - 0.3, p.z - 0.45, p.x + 0.3, p.z + 0.45, 1.6);
        break;
      case 'hay':
        A('paint').add(UNIT_CYL, mat(p.x, y + 0.7, p.z, 0.4, 1.4, 1.5, 1.4, Math.PI / 2), C('#b8a060'));
        collide(p.x - 0.75, p.z - 0.75, p.x + 0.75, p.z + 0.75, 1.4);
        break;
      case 'cellar': {
        A('paint').add(UNIT_BOX, mat(p.x, y + 0.25, p.z, p.rot, 2.4, 0.5, 2.0, -0.25), C('#7a6a50'));
        A('paint').add(UNIT_BOX, mat(p.x, y + 0.53, p.z, p.rot, 0.05, 0.03, 2.0, -0.25), dark);
        break;
      }
      default: break;
    }
  }
  // pumpkins in the patch (instanced spheres)
  {
    const pf = HM.AREAS.find(a => a.k === 'pumpkin');
    const list = [];
    for (let x = pf.r[0] + 1; x < pf.r[2] - 1; x += 1.6) for (let z = pf.r[1] + 1; z < pf.r[3] - 1; z += 3.2) {
      const h = HM.hash(x, z, 9);
      if (h < 0.42) list.push([x + (h - 0.2) * 2, z + HM.hash(z, x, 3) * 1.5, 0.35 + HM.hash(x, z, 4) * 0.35]);
    }
    const g = new THREE.SphereGeometry(0.5, 9, 6).scale(1, 0.72, 1);
    const m = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: 0xd2701e, roughness: 0.6 }), list.length);
    const d = new THREE.Object3D();
    list.forEach(([x, z, s], i) => { d.position.set(x, surfaceY(x, z) + s * 0.34, z); d.scale.setScalar(s * 1.8); d.updateMatrix(); m.setMatrixAt(i, d.matrix); });
    m.receiveShadow = true; root.add(m);
  }
  // cars as instanced meshes, one per model
  // quarry: broken limestone ledges around the pit walls, so it reads as a cut
  // quarry and not a smooth bowl
  {
    const q = HM.QUARRY, list = [];
    for (const [ring, n, s0] of [[1.0, 90, 1.5], [0.92, 80, 1.9], [0.8, 70, 1.7], [0.64, 54, 1.3]]) {
      for (let i = 0; i < n; i++) {
        const a = (i + HM.hash(i, ring, 7)) / n * Math.PI * 2;
        const r = ring + (HM.hash(i, ring, 8) - 0.5) * 0.05;
        const x = q.x + Math.cos(a) * q.rx * r, z = q.z + Math.sin(a) * q.rz * r;
        list.push([x, surfaceY(x, z), z, s0 * (0.6 + HM.hash(i, ring, 9) * 0.8), a]);
      }
    }
    const g = new THREE.IcosahedronGeometry(1, 0);
    const m = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: 0x8e897e, roughness: 0.95, flatShading: true }), list.length);
    const d = new THREE.Object3D(), col = new THREE.Color();
    list.forEach(([x, y, z, s, a], i) => {
      d.position.set(x, y + s * 0.2, z); d.rotation.set(HM.hash(i, 1) * 3, a, HM.hash(i, 2) * 3);
      d.scale.set(s * 1.6, s, s * 1.2); d.updateMatrix(); m.setMatrixAt(i, d.matrix);
      const v = 0.75 + HM.hash(i, 3) * 0.3; m.setColorAt(i, col.setRGB(v, v * 0.97, v * 0.9));
    });
    m.castShadow = true; m.receiveShadow = true; m.name = 'quarry ledges'; root.add(m);
  }
  for (const [model, list] of instCars) {
    const { geo } = carGeoOf(model);
    const m = new THREE.InstancedMesh(geo, MAT.gloss, list.length);
    const d = new THREE.Object3D();
    list.forEach((c, i) => { d.position.set(c.x, surfaceY(c.x, c.z), c.z); d.rotation.set(0, c.rot, 0); d.updateMatrix(); m.setMatrixAt(i, d.matrix); m.setColorAt(i, C(c.color)); });
    m.castShadow = true; m.receiveShadow = true; m.name = 'cars:' + model;
    root.add(m);
  }
  // utility poles + wires
  {
    const wirePos = [];
    for (const line of HM.POLE_LINES) {
      line.forEach(([x, z], i) => {
        const y = surfaceY(x, z);
        const nx = line[Math.min(i + 1, line.length - 1)][0] - line[Math.max(i - 1, 0)][0];
        const nz = line[Math.min(i + 1, line.length - 1)][1] - line[Math.max(i - 1, 0)][1];
        const a = Math.atan2(nx, nz);
        acc('paint', x, z).add(UNIT_CYL6, mat(x, y + 4.6, z, 0, 0.26, 9.2, 0.26), pole);
        acc('paint', x, z).add(UNIT_BOX, mat(x, y + 8.6, z, a, 2.2, 0.12, 0.12), pole);
        if (i % 5 === 2) acc('paint', x, z).add(UNIT_CYL, mat(x + 0.3, y + 7.6, z, 0, 0.5, 0.9, 0.5), C('#6a6e70'));
        collide(x - 0.14, z - 0.14, x + 0.14, z + 0.14, 9);
        if (i === 0) return;
        const [px, pz] = line[i - 1];
        const py = surfaceY(px, pz);
        for (const off of [-0.95, 0, 0.95]) {
          const ox = Math.cos(a) * off, oz = -Math.sin(a) * off;
          const N = 8;
          for (let k = 0; k < N; k++) {
            const t0 = k / N, t1 = (k + 1) / N;
            const sag = t => -0.9 * 4 * t * (1 - t);
            wirePos.push(px + (x - px) * t0 + ox, py + (y - py) * t0 + 8.68 + sag(t0), pz + (z - pz) * t0 + oz,
              px + (x - px) * t1 + ox, py + (y - py) * t1 + 8.68 + sag(t1), pz + (z - pz) * t1 + oz);
          }
        }
      });
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(wirePos, 3));
    const wires = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x1a1a1a, transparent: true, opacity: 0.8 }));
    wires.name = 'power lines'; root.add(wires);
  }
  // lab chain-link fence
  {
    const posts = [], panel = new Acc();
    for (const f of HM.FENCES) for (let i = 0; i < f.pts.length - 1; i++) {
      const [ax, az] = f.pts[i], [bx, bz] = f.pts[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      const a = Math.atan2(bx - ax, bz - az);
      const cx = (ax + bx) / 2, cz = (az + bz) / 2;
      const g = new THREE.PlaneGeometry(len, 2.6);
      const uv = g.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * len / 0.9, uv.getY(k) * 2.6 / 0.9);
      panel.add(g, mat(cx, surfaceY(cx, cz) + 1.3, cz, a + Math.PI / 2));
      for (let s = 0; s <= len; s += 3) posts.push([ax + (bx - ax) * s / len, az + (bz - az) * s / len]);
      // barbed wire: three strands on outriggers
      collide(Math.min(ax, bx) - 0.08, Math.min(az, bz) - 0.08, Math.max(ax, bx) + 0.08, Math.max(az, bz) + 0.08, 2.6);
    }
    const pm = new THREE.Mesh(panel.build(), MAT.chain); pm.castShadow = false; pm.receiveShadow = true; pm.name = 'lab fence'; root.add(pm);
    for (const [x, z] of posts) {
      acc('paint', x, z).add(UNIT_CYL6, mat(x, surfaceY(x, z) + 1.45, z, 0, 0.08, 2.9, 0.08), C('#9a9c9a'));
      acc('paint', x, z).add(UNIT_BOX, mat(x, surfaceY(x, z) + 2.95, z, 0, 0.05, 0.4, 0.05, 0.6), C('#7a7c7a'));
    }
  }

  // ---------------------------------------------------------------- build the merged meshes
  const wallTex = (kind, windows) => wallSurface ? wallSurface(kind, { windows }) : null;
  const roofTex = kind => roofSurface ? roofSurface(kind) : null;
  const matCache = new Map();
  function materialFor(key) {
    if (MAT[key]) return MAT[key];
    if (matCache.has(key)) return matCache.get(key);
    let m;
    if (key.startsWith('wall:')) { const [, kind, win] = key.split(':'); m = new THREE.MeshStandardMaterial({ map: wallTex(kind, +win), vertexColors: true, roughness: 0.9 }); }
    else if (key.startsWith('roof:')) m = new THREE.MeshStandardMaterial({ map: roofTex(key.slice(5)), vertexColors: true, roughness: 0.95 });
    else m = MAT.paint;
    matCache.set(key, m);
    return m;
  }
  const meshes = [];
  for (const a of accs.values()) {
    if (a.empty) continue;
    const m = new THREE.Mesh(a.build(), materialFor(a.key));
    const order = m.material.userData.order;
    if (order != null) { m.renderOrder = order; m.receiveShadow = true; }
    else { m.castShadow = a.key !== 'line' && a.key !== 'sign'; m.receiveShadow = true; }
    m.name = 'hk:' + a.key;
    root.add(m); meshes.push(m);
  }
  // landmark groups
  for (const L of landmarkGroups.values()) {
    const g = new THREE.Group(); g.name = 'landmark:' + L.id;
    for (const [key, a] of L.accs) {
      if (a.empty) continue;
      const m = new THREE.Mesh(a.build(), materialFor(key));
      m.castShadow = key !== 'sign'; m.receiveShadow = true;
      g.add(m);
    }
    root.add(g); L.group = g;
  }

  // ---------------------------------------------------------------- far woods
  const far = buildFarWoods(surfaceY, coarse, T.trees);
  root.add(far.mesh);

  // ---------------------------------------------------------------- GLB landmarks
  const glbState = { manifest: null, placed: [], errors: [] };
  // ---------------------------------------------------------------- 2D art
  const { mapArt, mapScale: MAP_S, groundArt } = opts.art || makeHawkinsArt();
  // Landmark colliders join `colliders` once we know whether a hand-built GLB
  // replaced the stand-in (its own collider boxes) or not (the stand-in box).
  // A placed GLB is also repainted onto the map art with its real footprint.
  const ready = loadManifestGLBs(landmarkGroups, glbState, surfaceY).catch(e => { glbState.errors.push(String(e)); }).then(() => {
    const ctx = mapArt.getContext('2d');
    for (const L of landmarkGroups.values()) {
      if (L.glbColliders && L.glbColliders.length) {
        for (const b of [L.main, ...L.parts]) {
          const [x0, z0] = HM.worldToArt(b.x - b.w / 2 - 0.5, b.z - b.d / 2 - 0.5, MAP_S);
          ctx.fillStyle = '#8a9a62'; ctx.fillRect(x0, z0, (b.w + 1) * MAP_S, (b.d + 1) * MAP_S);
        }
        for (const c of L.glbColliders) {
          const [x0, z0] = HM.worldToArt(c.minX, c.minZ, MAP_S);
          ctx.fillStyle = '#c9563c'; ctx.fillRect(x0, z0, (c.maxX - c.minX) * MAP_S, (c.maxZ - c.minZ) * MAP_S);
          ctx.strokeStyle = 'rgba(20,16,12,.75)'; ctx.lineWidth = 1; ctx.strokeRect(x0, z0, (c.maxX - c.minX) * MAP_S, (c.maxZ - c.minZ) * MAP_S);
        }
        colliders.push(...L.glbColliders);
      } else colliders.push(...L.colliders);
    }
  });

  return {
    root, colliders, meshes, landmarkGroups, glbState, ready, mapArt, mapScale: MAP_S, groundArt, loose,
    update(camera) { far.update(camera); },
    stats() { return { meshes: meshes.length, landmarks: landmarkGroups.size, colliders: colliders.length, farTrees: far.count, glb: glbState.placed.slice(), glbErrors: glbState.errors.slice() }; },
  };
}

// ---------------------------------------------------------------- 2D art
// mapArt: the minimap / Z-map drawing. groundArt: the terrain colour texture.
// Both come from hawkins-map.js drawMapArt, so ground, minimap and full map
// are the same drawing at the same scale.
export function makeHawkinsArt(mapScale = 2, groundScale = 2) {
  const mapArt = document.createElement('canvas');
  mapArt.width = HM.W * mapScale; mapArt.height = HM.D * mapScale;
  HM.drawMapArt(mapArt.getContext('2d', { willReadFrequently: true }), mapScale);
  const groundArt = document.createElement('canvas');
  groundArt.width = HM.W * groundScale; groundArt.height = HM.D * groundScale;
  HM.drawMapArt(groundArt.getContext('2d'), groundScale, { ground: true });
  return { mapArt, mapScale, groundArt, groundScale };
}

// ---------------------------------------------------------------- far woods
function buildFarWoods(surfaceY, coarse, atlas) {
  const step = coarse ? 11 : 8.5;
  const margin = 260;
  // bucketed into 280 m chunks so the frustum culls what is behind the camera
  const FCH = 280, buckets = new Map();
  let count = 0;
  for (let z = -HM.HD - margin; z < HM.HD + margin; z += step) for (let x = -HM.HW - margin; x < HM.HW + margin; x += step) {
    const jx = x + (HM.hash(x, z, 1) - 0.5) * step * 0.9, jz = z + (HM.hash(x, z, 2) - 0.5) * step * 0.9;
    const inside = Math.abs(jx) < HM.HW && Math.abs(jz) < HM.HD;
    if (inside && !HM.isForestAt(jx, jz)) continue;
    // keep off the roads that leave the map
    if (!inside && (Math.abs(jx - 520) < 10 || Math.abs(jz + 30) < 10 && jx > 0)) continue;
    const kind = HM.hash(x, z, 3);
    const cell = kind < 0.22 ? 0 : kind < 0.4 ? 1 : kind < 0.72 ? 2 : 3;
    const h = (cell < 2 ? 14 : 12) + HM.hash(x, z, 4) * 8;
    const w = h * (cell < 2 ? 0.42 : 0.62);
    const y = inside ? surfaceY(jx, jz) : -0.6;
    const u0 = cell / 4, u1 = u0 + 0.25;
    const bk = `${Math.floor(jx / FCH)},${Math.floor(jz / FCH)}`;
    let B = buckets.get(bk);
    if (!B) { B = { pos: [], uv: [], nrm: [], col: [] }; buckets.set(bk, B); }
    for (const a of [HM.hash(x, z, 5) * Math.PI, HM.hash(x, z, 5) * Math.PI + Math.PI / 2]) {
      const dx = Math.cos(a) * w / 2, dz = Math.sin(a) * w / 2;
      const q = [[jx - dx, y, jz - dz], [jx + dx, y, jz + dz], [jx + dx, y + h, jz + dz], [jx - dx, y + h, jz - dz]];
      const qu = [[u0, 0], [u1, 0], [u1, 1], [u0, 1]];
      for (const i of [0, 1, 2, 0, 2, 3]) { B.pos.push(...q[i]); B.uv.push(...qu[i]); B.nrm.push(0, 1, 0); B.col.push(1, 1, 1); }
    }
    count++;
  }
  // 镇上的行道树 / 后院树也要有远景替身：不然顺着一条长街看过去，82 m 外的树一下子全没了。
  // 阔叶树一半是秋天的黄 / 橙 / 褐色（和近处实例树的配色一致）
  for (const t of HM.YARD_TREES) {
    const hue = HM.hash(t.x * 3.1, t.z * 1.7, 9);
    const cell = t.pine ? (hue < 0.5 ? 0 : 1) : (hue < 0.5 ? 2 : 3);
    const h = t.pine ? 15 + hue * 6 : 13 + hue * 7;
    const w = h * (t.pine ? 0.42 : 0.66);
    const y = surfaceY(t.x, t.z);
    const u0 = cell / 4, u1 = u0 + 0.25;
    const bk = `${Math.floor(t.x / FCH)},${Math.floor(t.z / FCH)}`;
    let B = buckets.get(bk);
    if (!B) { B = { pos: [], uv: [], nrm: [], col: [] }; buckets.set(bk, B); }
    const autumn = !t.pine && hue > 0.42;
    const k = autumn ? (hue - 0.42) / 0.58 : 0;
    const c = autumn ? [1.12 + k * 0.1, 0.80 - k * 0.12, 0.48 - k * 0.1] : [0.96, 1, 0.92];
    const a0 = hue * Math.PI;
    for (const a of [a0, a0 + Math.PI / 2]) {
      const dx = Math.cos(a) * w / 2, dz = Math.sin(a) * w / 2;
      const q = [[t.x - dx, y, t.z - dz], [t.x + dx, y, t.z + dz], [t.x + dx, y + h, t.z + dz], [t.x - dx, y + h, t.z - dz]];
      const qu = [[u0, 0], [u1, 0], [u1, 1], [u0, 1]];
      for (const i of [0, 1, 2, 0, 2, 3]) { B.pos.push(...q[i]); B.uv.push(...qu[i]); B.nrm.push(0, 1, 0); B.col.push(...c); }
    }
    count++;
  }
  const near = { value: coarse ? 56 : 70 };
  const m = new THREE.MeshLambertMaterial({ map: atlas, alphaTest: 0.5, side: THREE.DoubleSide, color: 0xc8ccb8, vertexColors: true });
  m.onBeforeCompile = sh => {
    sh.uniforms.uFarNear = near;
    sh.fragmentShader = 'uniform float uFarNear;\n' + sh.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      float hkN = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
      if (length(vViewPosition) < uFarNear + hkN * 22.0) discard;`);
  };
  m.customProgramCacheKey = () => 'hk-farwoods';
  const mesh = new THREE.Group();
  mesh.name = 'far woods';
  for (const B of buckets.values()) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(B.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(B.uv, 2));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(B.nrm, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(B.col, 3));
    g.computeBoundingSphere();
    const c = new THREE.Mesh(g, m); c.name = 'far woods';
    mesh.add(c);
  }
  return { mesh, count, update() {} };
}

// ---------------------------------------------------------------- GLB manifest
const LANDMARK_KEYS = {
  wheeler_house: ['wheeler'], byers_house: ['byershouse', 'byers'], police_station: ['police'], hawkins_lab: ['hawkinslab', 'lab', 'laboratory'],
  middle_school: ['middleschool', 'school'], melvalds: ['melvald'], bennys: ['benny'], library: ['library', 'courthouse'],
  harrington_house: ['harrington'], hopper_trailer: ['hopper', 'trailer'],
};
const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
async function loadManifestGLBs(groups, st, surfaceY) {
  let man;
  try {
    const r = await fetch('./assets/town/manifest.json', { cache: 'no-store' });
    if (!r.ok) return;
    man = await r.json();
  } catch (e) { return; }
  st.manifest = man;
  let entries = Array.isArray(man) ? man : Array.isArray(man.buildings) ? man.buildings : Array.isArray(man.assets) ? man.assets
    : Object.entries(man.buildings || man).map(([k, v]) => (typeof v === 'object' ? { id: k, ...v } : null)).filter(Boolean);
  const loader = new GLTFLoader();
  for (const e of entries) {
    const key = norm(e.id || e.name || e.key || e.file);
    const lid = Object.keys(LANDMARK_KEYS).find(l => LANDMARK_KEYS[l].some(k => key.includes(k)) && !(l === 'byers_house' && key.includes('castle')));
    const L = lid && groups.get(lid);
    if (!L || L.glb) continue;
    const resolve = f => {
      if (!f) return null;
      if (f.startsWith('web/')) return './' + f.slice(4);
      if (f.startsWith('assets/')) return './' + f;
      if (/^(\.|\/|https?:)/.test(f)) return f;
      return './assets/town/' + f;
    };
    const file = resolve(e.file || e.glb || e.path || e.url || e.model);
    if (!file) continue;
    const lod1 = resolve(e.lod1);
    try {
      const [gltf, gl1] = await Promise.all([loader.loadAsync(file), lod1 ? loader.loadAsync(lod1).catch(() => null) : null]);
      const b = L.main;
      const door = HM.doorOf(b, 0);
      let obj = gltf.scene;
      if (gl1) {
        // near: full model, past 70 m the lighter LOD1
        const lod = new THREE.LOD();
        lod.addLevel(gltf.scene, 0);
        lod.addLevel(gl1.scene, 70);
        obj = lod;
      }
      obj.position.set(door.x, surfaceY(door.x, door.z), door.z);
      const rot = HM.FACE_ROT[b.face] + (+e.rotY || 0);
      obj.rotation.y = rot;
      if (e.scale) obj.scale.setScalar(+e.scale);
      obj.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      obj.name = 'glb:' + lid;
      L.group.parent.add(obj);
      L.group.visible = false;
      L.glb = obj;
      // collider boxes in model space -> world AABBs (rotations are multiples of 90 deg)
      const boxes = Array.isArray(e.colliders) && e.colliders.length ? e.colliders
        : e.bbox ? [e.bbox] : null;
      if (boxes) {
        const c = Math.round(Math.cos(rot)), s = Math.round(Math.sin(rot)), k = +e.scale || 1;
        L.glbColliders = boxes.map(bx => {
          const pts = [[bx.min[0], bx.min[2]], [bx.max[0], bx.max[2]]].map(([x, z]) => [door.x + (x * c + z * s) * k, door.z + (-x * s + z * c) * k]);
          return { minX: Math.min(pts[0][0], pts[1][0]), maxX: Math.max(pts[0][0], pts[1][0]), minZ: Math.min(pts[0][1], pts[1][1]), maxZ: Math.max(pts[0][1], pts[1][1]), h: (bx.max[1] - bx.min[1]) * k, y: 0 };
        });
      }
      st.placed.push({ id: lid, file });
    } catch (err) { st.errors.push(lid + ': ' + (err && err.message || err)); }
  }
}

// ---------------------------------------------------------------- alignment check
// For every landmark and a sample of roads: is the map art painting a
// building / road at that world point, and does a vertical ray in the 3D
// world hit a building / road there? Returns per-item pixel coordinates too.
export function alignCheck(world, extraRoots = []) {
  const ctx = world.mapArt.getContext('2d');
  const s = world.mapScale;
  const ray = new THREE.Raycaster();
  const roots = [world.root, ...extraRoots];
  const hitY = (x, z, filter) => {
    ray.set(new THREE.Vector3(x, 80, z), new THREE.Vector3(0, -1, 0));
    ray.far = 200;
    const shown = o => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
    const hits = ray.intersectObjects(roots, true).filter(h => shown(h.object) && (!filter || filter(h.object)));
    return hits.length ? hits[0].point.y : null;
  };
  const out = { landmarks: [], roads: { n: 0, artOk: 0, worldOk: 0 }, buildings: { n: 0, artOk: 0, worldOk: 0 } };
  const isRoof = px => !(px[1] > px[0] + 10 && px[1] > px[2]);   // not a green ground pixel
  for (const b of HM.BUILDINGS) {
    const [ax, az] = HM.worldToArt(b.x, b.z, s);
    const px = ctx.getImageData(Math.round(ax), Math.round(az), 1, 1).data;
    const y = hitY(b.x, b.z, o => !/far woods|hk:(asphalt|concrete|gravel|dirt|line)/.test(o.name));
    const artOk = isRoof(px), worldOk = y != null && y > 1.5;
    out.buildings.n++; if (artOk) out.buildings.artOk++; if (worldOk) out.buildings.worldOk++;
    if (b.landmark && !b.landmark.endsWith('__part')) out.landmarks.push({ id: b.id, world: [+b.x.toFixed(1), +b.z.toFixed(1)], artPx: [Math.round(ax), Math.round(az)], artRGB: [px[0], px[1], px[2]], roofY: y && +y.toFixed(2), ok: artOk && worldOk });
  }
  for (const r of HM.ROADS) {
    if (r.kind === 'trail') continue;
    for (let i = 0; i < r.pts.length - 1; i++) {
      const [x0, z0] = r.pts[i], [x1, z1] = r.pts[i + 1];
      const x = (x0 + x1) / 2, z = (z0 + z1) / 2;
      const [ax, az] = HM.worldToArt(x, z, s);
      const px = ctx.getImageData(Math.round(ax), Math.round(az), 1, 1).data;
      const artOk = Math.abs(px[0] - px[1]) < 24 && Math.abs(px[1] - px[2]) < 30 || px[0] > px[1];   // grey or brown, not green
      const y = hitY(x, z, o => /hk:(asphalt|concrete|gravel|dirt|line)/.test(o.name));
      out.roads.n++; if (artOk) out.roads.artOk++; if (y != null) out.roads.worldOk++;
    }
  }
  return out;
}
