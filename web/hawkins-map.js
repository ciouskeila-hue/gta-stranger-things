// ===========================================================================
//  HAWKINS MAP - the single authoritative layout of the overworld.
//
//  Everything that has a position in the open world comes from this file:
//  roads, lots, buildings, open ground versus woods, props, named places and
//  the mission waypoints. The 3D world (hawkins-world.js + game.js) and the
//  2D minimap / full map are both generated from these tables, so the map
//  and the world can never drift apart again.
//
//  Units are metres. World x runs west->east, world z runs north->south
//  (north is -z, the top of the map). The world spans x in [-W/2, W/2] and
//  z in [-D/2, D/2].
//
//  Town plan (Hawkins, Indiana, November 1983) - see C:\Users\pc\hawkins-ref\layout.md
//    * Downtown: a courthouse square (the Public Library with its clock
//      tower) ringed by two-floor brick storefronts - Main St on the north
//      side (Melvald's, RadioShack, Royal Furniture, the Hawk), Mulberry on
//      the west, Washington on the east, Oak on the south (Town Hall).
//    * Police station just off downtown on Mulberry.
//    * Residential grid west of downtown: Cherry, Maple, Olive Branch
//      (E-W) x Dearborn, Elm (N-S). 32-48 m lots, 10-14 m setbacks, lawns,
//      driveways, mailboxes, big yard trees. The Wheelers live at the quiet
//      west end of Maple St, by the cul-de-sac.
//    * North of Main St the woods start. Kerley Rd runs north-west into
//      them and crosses Cornwallis at "Mirkwood". Cornwallis runs east past
//      Loch Nora (the wealthy cul-de-sac, the Harringtons' pool) and west to
//      the Byers' dirt drive, alone in the trees. Castle Byers is behind it.
//    * Hawkins National Laboratory sits fenced in a clearing west-south-
//      west, off Randolph Rd; Benny's Burgers is further down Randolph at
//      the edge of the woods.
//    * Middle school + high school, parking and football field south-east.
//    * Merrill's pumpkin farm and fields south of Olive Branch Rd.
//    * Hopper's trailer by a pond north of town, Sattler Quarry north-east,
//      the state road on the east edge.
// ===========================================================================

export const W = 1120, D = 920, TILE = 4;
export const HW = W / 2, HD = D / 2;
export const COLS = W / TILE, ROWS = D / TILE;

// ---------------------------------------------------------------- RNG
export function hash(a, b = 0, c = 0) {
  let h = Math.imul(Math.round(a * 100) | 0, 0x27d4eb2d) ^ Math.imul(Math.round(b * 100) | 0, 0x165667b1) ^ Math.imul(c | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function rngOf(seed) {
  let s = (seed >>> 0) || 1;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

// ---------------------------------------------------------------- ROADS
export const ROAD_KINDS = {
  main:    { w: 13,  surf: 'asphalt', centre: 'yellow', edges: true },
  street:  { w: 9,   surf: 'asphalt', centre: null },
  county:  { w: 7.6, surf: 'asphalt', centre: 'yellow', edges: true },
  highway: { w: 11,  surf: 'asphalt', centre: 'yellow', edges: true },
  gravel:  { w: 5.5, surf: 'gravel' },
  dirt:    { w: 4,   surf: 'dirt' },
  drive:   { w: 3.4, surf: 'concrete' },
  trail:   { w: 1.6, surf: 'trail' },
};

export const ROADS = [
  { id: 'main', name: 'Main St', kind: 'main', pts: [[-250, -30], [560, -30]] },
  { id: 'kerley', name: 'Kerley Rd', kind: 'county', pts: [[-250, -30], [-258, -70], [-270, -120], [-284, -170], [-298, -232], [-308, -300], [-314, -380], [-318, -460]] },
  { id: 'cornwallis', name: 'Cornwallis', kind: 'county', pts: [[-560, -270], [-500, -266], [-440, -262], [-360, -250], [-298, -236], [-230, -232], [-170, -230], [-100, -222], [-30, -210], [40, -200]] },
  { id: 'elm_n', name: 'Elm St', kind: 'county', pts: [[40, -30], [40, -200]] },
  { id: 'elm', name: 'Elm St', kind: 'street', pts: [[40, -30], [40, 250]] },
  { id: 'dearborn', name: 'Dearborn St', kind: 'street', pts: [[-110, -30], [-110, 250]] },
  { id: 'cherry', name: 'Cherry St', kind: 'street', pts: [[-260, 70], [128, 70]] },
  { id: 'maple', name: 'Maple St', kind: 'street', pts: [[40, 170], [-218, 170]], bulb: [-230, 170, 13] },
  { id: 'olive', name: 'Olive Branch Rd', kind: 'county', pts: [[-260, 250], [212, 250]] },
  { id: 'mulberry', name: 'Mulberry St', kind: 'street', pts: [[128, -30], [128, 150]] },
  { id: 'washington', name: 'Washington St', kind: 'street', pts: [[212, -30], [212, 250]] },
  { id: 'oak', name: 'Oak St', kind: 'street', pts: [[128, 50], [212, 50]] },
  { id: 'school', name: 'School Rd', kind: 'street', pts: [[212, 200], [450, 200]] },
  { id: 'randolph', name: 'Randolph Rd', kind: 'county', pts: [[-260, 70], [-276, 100], [-298, 145], [-320, 205], [-330, 270], [-322, 340], [-308, 400], [-300, 460]] },
  { id: 'lab_spur', name: 'Randolph Rd', kind: 'street', pts: [[-330, 270], [-376, 270]] },
  { id: 'highway', name: 'State Rd 7', kind: 'highway', pts: [[520, -460], [520, 460]] },
  { id: 'quarry_rd', name: 'Quarry Rd', kind: 'gravel', pts: [[380, -30], [384, -100], [396, -180], [408, -258]] },
  { id: 'lake_rd', name: 'Lake Rd', kind: 'dirt', pts: [[250, -30], [244, -90], [222, -150], [194, -188]] },
  { id: 'byers_drive', name: '', kind: 'dirt', pts: [[-440, -262], [-443, -290], [-449, -316]] },
  { id: 'loch_nora', name: 'Loch Nora Ct', kind: 'street', pts: [[-120, -224], [-120, -152]], bulb: [-120, -142, 13] },
  { id: 'farm_drive', name: '', kind: 'dirt', pts: [[0, 250], [0, 332]] },
  { id: 'lab_track', name: '', kind: 'dirt', pts: [[-460, 350], [-458, 372]] },
  { id: 'trail_mirk', name: '', kind: 'trail', pts: [[-304, -236], [-336, -204], [-366, -168], [-392, -120], [-402, -70]] },
  { id: 'trail_castle', name: '', kind: 'trail', pts: [[-452, -342], [-470, -362], [-488, -380]] },
];
export const roadWidth = r => r.w || ROAD_KINDS[r.kind].w;

// ---------------------------------------------------------------- SHAPES
// r: [x0, z0, x1, z1]   c: [x, z, radius]   e: [x, z, rx, rz]
export const inShape = (s, x, z) => {
  if (s.r) return x >= s.r[0] && x <= s.r[2] && z >= s.r[1] && z <= s.r[3];
  if (s.c) return (x - s.c[0]) ** 2 + (z - s.c[1]) ** 2 <= s.c[2] ** 2;
  if (s.e) return ((x - s.e[0]) / s.e[2]) ** 2 + ((z - s.e[1]) / s.e[3]) ** 2 <= 1;
  return false;
};

// Ground that is not woods. Everything else is forest.
const OPEN = [
  { r: [-268, -40, 250, 262] },          // the town: residential + downtown
  { r: [88, -80, 252, 92] },             // downtown incl. the north storefront row
  { r: [250, -92, 376, 30] },            // east end of Main: Bradley's Big Buy, shops, auto repair
  { r: [206, 186, 470, 362] },           // schools, parking, football field
  { r: [-268, 262, 345, 460] },          // farm fields south of Olive Branch
  { r: [-556, 176, -358, 364] },         // lab clearing inside / around the fence
  { c: [-285, 401, 30] },                // Benny's
  { c: [-448, -330, 30] },               // Byers' yard
  { c: [-120, -112, 34] },               // Harringtons
  { c: [-142, -190, 20] }, { c: [-98, -184, 20] }, { c: [-60, -244, 20] }, { c: [-200, -256, 20] },
  { c: [196, -210, 52] },                // Hopper's trailer + pond
  { e: [420, -330, 84, 64] },            // quarry rim
  { r: [470, -80, 560, 40] },            // state road junction, gas station
];

// Named areas for the HUD ("where am I"). First match wins.
export const ZONES = [
  { name: '霍金斯国家实验室', r: [-560, 170, -350, 380] },
  { name: '拜尔斯城堡', c: [-490, -383, 26] },
  { name: '拜尔斯家', c: [-448, -320, 64] },
  { name: '米尔克伍德', c: [-300, -236, 70] },
  { name: '洛克诺拉', r: [-230, -272, -20, -80] },
  { name: '萨特勒采石场', c: [420, -320, 110] },
  { name: '霍普的拖车', c: [196, -205, 70] },
  { name: '本尼汉堡', c: [-290, 400, 50] },
  { name: '霍金斯警局', r: [88, 90, 124, 152] },
  { name: '霍金斯镇中心', r: [88, -72, 252, 92] },
  { name: '主街东段', r: [250, -92, 376, 30] },
  { name: '霍金斯中学', r: [212, 186, 470, 362] },
  { name: '梅里尔农场', r: [-268, 262, 345, 460] },
  { name: '枫树街', r: [-260, 118, 40, 214] },
  { name: '住宅区', r: [-268, -40, 128, 262] },
  { name: '州道 7 号', r: [496, -460, 544, 460] },
];
export function areaAt(x, z) {
  for (const zn of ZONES) if (inShape(zn, x, z)) return zn.name;
  return isForestAt(x, z) ? '森林' : '霍金斯郊外';
}

// ---------------------------------------------------------------- PALETTE
const HOUSE_WALLS = ['#e8e2d0', '#d9d0b4', '#c9cfc8', '#b9c3c6', '#d8c79c', '#a9b294', '#e6dcc4', '#c4b49a', '#9fa9ad', '#f0ede2', '#b98e72', '#cdbfa6'];
const HOUSE_ROOFS = ['#3b3532', '#4a4440', '#2f2d2c', '#5a4a3e', '#55524d', '#3d3a36', '#6a5444'];
const SHOP_WALLS = ['#8a4a36', '#9b5a40', '#7e3f30', '#b07a55', '#c8b496', '#a05a44', '#6f3d33', '#d0c2a4', '#8c6248'];

// ---------------------------------------------------------------- TABLES
// A building is a box: centre (x, z), footprint w (along x) by d (along z),
// wall height h. face: which side the front door is on (N/S/E/W).
// kind: house | garage | shop | theater | civic | school | church | barn |
//       silo | shed | trailer | lab | diner
// landmark: id that a hand-built GLB (assets/town/manifest.json) may replace.
export const BUILDINGS = [];
export const LOTS = [];           // residential lots (lawn rect)
export const AREAS = [];          // painted ground: lot / sidewalk / square / field / pumpkin / water / gravel / track / rock / deck
export const PROPS = [];          // { t: type, x, z, rot, ... }
export const YARD_TREES = [];     // { x, z, pine }
export const SHRUBS = [];         // { x, z }
export const DRIVES = [];         // { x, z0, z1, w } driveway strips (N-S)
export const WALKS = [];          // front walks { x0, z0, x1, z1 }

export const FACE_VEC = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] };
export const FACE_ROT = { S: 0, E: Math.PI / 2, N: Math.PI, W: -Math.PI / 2 };

function building(o) {
  const b = { floors: 1, ...o };
  BUILDINGS.push(b);
  return b;
}
// front door point of a building (ground, `out` metres outside the facade)
export function doorOf(b, out = 0) {
  const [fx, fz] = FACE_VEC[b.face || 'S'];
  const half = fx ? b.w / 2 : b.d / 2;
  const off = b.doorOff || 0;
  // r = (fz, -fx) runs left->right along the facade seen from outside
  return { x: b.x + fx * (half + out) + fz * off, z: b.z + fz * (half + out) - fx * off };
}

// ---- residential lots ----------------------------------------------------
// A row of lots along an E-W street at z = zs. side -1 = north side (houses
// face south), +1 = south side (houses face north).
const SPECIAL_LOTS = new Map();   // "street:side:x" -> overrides
function lotRow(street, zs, side, x0, x1, lotW, depth, seed) {
  const n = Math.floor((x1 - x0) / lotW);
  const pad = ((x1 - x0) - n * lotW) / 2;
  const roadHalf = ROAD_KINDS[ROADS.find(r => r.id === street).kind].w / 2;
  for (let i = 0; i < n; i++) {
    const cx = x0 + pad + lotW * (i + 0.5);
    const sp = SPECIAL_LOTS.get(`${street}:${side}:${Math.round(cx)}`) || {};
    const r = rngOf(Math.floor(hash(cx, zs, seed) * 4294967296));
    const lot = {
      street, side, x: cx, w: lotW,
      z0: side < 0 ? zs - roadHalf - depth : zs + roadHalf,
      z1: side < 0 ? zs - roadHalf : zs + roadHalf + depth,
    };
    LOTS.push(lot);
    if (sp.empty || (!sp.id && r() < 0.13)) { lot.empty = true; yardTrees(lot, r, 3); continue; }
    house(lot, zs, roadHalf, r, sp);
  }
}

function house(lot, zs, roadHalf, r, sp) {
  const side = lot.side;
  const face = side < 0 ? 'S' : 'N';
  const two = sp.floors ? sp.floors === 2 : r() < 0.45;
  const w = sp.w || (two ? 11 + r() * 3.5 : 12 + r() * 4);
  const d = sp.d || (two ? 8.5 + r() * 2 : 8.5 + r() * 2.5);
  const h = two ? 5.9 : 3.1;
  const setback = sp.setback || (10 + r() * 4);
  const roadEdge = zs + side * roadHalf;
  const zc = roadEdge + side * (setback + d / 2);
  const gtype = sp.garage || (r() < 0.5 ? 'attached' : r() < 0.6 ? 'detached' : 'none');
  const gside = sp.gside || (r() < 0.5 ? -1 : 1);
  let xc = lot.x;
  if (gtype === 'attached') xc -= gside * 3.4;
  const wall = sp.wall || HOUSE_WALLS[Math.floor(r() * HOUSE_WALLS.length)];
  const roof = sp.roof || HOUSE_ROOFS[Math.floor(r() * HOUSE_ROOFS.length)];
  const b = building({
    id: sp.id || `house_${lot.street}_${side}_${Math.round(lot.x)}`, kind: 'house', name: sp.name,
    x: xc, z: zc, w, d, h, floors: two ? 2 : 1, face, wall, roof,
    porch: sp.porch ?? (r() < 0.55), shutters: r() < 0.5, landmark: sp.landmark,
    tripo: sp.landmark ? undefined : (two ? (r() < 0.55 ? 'house_colonial' : 'house_splitlevel') : (r() < 0.55 ? 'house_ranch' : 'house_capecod')),
    doorOff: sp.doorOff ?? (r() - 0.5) * w * 0.3,
  });
  lot.house = b;
  let dx;
  // the ranch GLB carries its own attached garage; skip the procedural one
  const skipGarage = b.tripo === 'house_ranch' || b.tripo === 'house_splitlevel';
  if (gtype === 'attached') {
    const gw = 6.6, gd = 7.5;
    const gx = xc + gside * (w / 2 + gw / 2);
    const gz = roadEdge + side * (setback + 1.2 + gd / 2);
    if (!skipGarage) building({ id: b.id + '_garage', kind: 'garage', x: gx, z: gz, w: gw, d: gd, h: 2.9, face, wall, roof, parent: b.id, landmark: sp.landmark ? sp.landmark + '__part' : undefined });
    dx = gx;
    DRIVES.push({ x: gx, z0: roadEdge, z1: gz - side * gd / 2, w: 4.8 });
  } else if (gtype === 'detached') {
    const gw = 6.4, gd = 7;
    const gx = lot.x + gside * (lot.w / 2 - gw / 2 - 2.5);
    const gz = zc + side * (d / 2 + 6 + gd / 2);
    if (!skipGarage) building({ id: b.id + '_garage', kind: 'garage', x: gx, z: gz, w: gw, d: gd, h: 2.7, face, wall, roof });
    dx = gx;
    DRIVES.push({ x: gx, z0: roadEdge, z1: gz - side * gd / 2, w: 3.2 });
  } else {
    dx = lot.x + gside * (lot.w / 2 - 3.5);
    DRIVES.push({ x: dx, z0: roadEdge, z1: zc, w: 3.2 });
  }
  lot.drive = dx;
  const door = doorOf(b);
  WALKS.push({ x0: door.x, z0: door.z, x1: door.x, z1: roadEdge });
  PROPS.push({ t: 'mailbox', x: dx + (dx > lot.x ? -2.8 : 2.8), z: roadEdge + side * 1.1, rot: FACE_ROT[face] });
  if (sp.car || (!sp.id && r() < 0.45)) PROPS.push({ t: 'car', x: dx, z: roadEdge + side * 6.5, rot: side < 0 ? 0 : Math.PI, color: sp.carColor ?? Math.floor(r() * 8), model: sp.car || (r() < 0.3 ? 'wagon' : 'sedan') });
  for (let k = 0; k < 4; k++) if (r() < 0.75) {
    const sx = xc + (k - 1.5) * w * 0.24;
    if (Math.abs(sx - door.x) < 1.8) continue;
    SHRUBS.push({ x: sx, z: zc - side * (d / 2 + 1.0) });
  }
  yardTrees(lot, r, 2 + (r() < 0.5 ? 1 : 0), b);
}

function yardTrees(lot, r, n, b) {
  for (let k = 0, tries = 0; k < n && tries < 14; tries++) {
    const x = lot.x + (r() - 0.5) * (lot.w - 6);
    const z = lot.z0 + 3 + r() * (lot.z1 - lot.z0 - 6);
    if (b && Math.abs(x - b.x) < b.w / 2 + 6 && Math.abs(z - b.z) < b.d / 2 + 5) continue;
    if (BUILDINGS.some(o => Math.abs(x - o.x) < o.w / 2 + 3.5 && Math.abs(z - o.z) < o.d / 2 + 3.5)) continue;
    if (DRIVES.some(dv => Math.abs(x - dv.x) < 4.5 && z > Math.min(dv.z0, dv.z1) - 4 && z < Math.max(dv.z0, dv.z1) + 4)) continue;
    YARD_TREES.push({ x, z, pine: r() < 0.18 });
    k++;
  }
}

// ---- named houses --------------------------------------------------------
SPECIAL_LOTS.set('maple:-1:-176', {
  id: 'wheeler_house', landmark: 'wheeler_house', name: '惠勒家',
  floors: 2, w: 15, d: 10.5, setback: 12, garage: 'attached', gside: 1, doorOff: 0,
  wall: '#d8cdb2', roof: '#3a3532', porch: true, car: 'wagon', carColor: 2,
});
SPECIAL_LOTS.set('maple:-1:-136', { id: 'sinclair_house', name: '辛克莱家', floors: 1, garage: 'detached', wall: '#c7b79a' });
SPECIAL_LOTS.set('cherry:-1:-52', { id: 'holland_house', name: '霍兰德家', floors: 2, garage: 'attached', gside: -1, wall: '#e9e5d8', roof: '#4a4440', porch: true });
SPECIAL_LOTS.set('cherry:1:16', { id: 'henderson_house', name: '亨德森家', floors: 1, garage: 'none', wall: '#bcc6c9' });

// Rows. Between Main (-30) and Cherry (70), Cherry and Maple (170), Maple and
// Olive Branch (250). Lot depth leaves real back yards.
lotRow('main', -30, 1, -244, -116, 32, 42, 1);
lotRow('main', -30, 1, -104, 34, 34, 42, 2);
lotRow('cherry', 70, -1, -250, -116, 34, 42, 3);
lotRow('cherry', 70, -1, -104, 34, 34, 42, 4);
lotRow('cherry', 70, -1, 46, 94, 48, 42, 5);
lotRow('cherry', 70, 1, -250, -116, 34, 42, 6);
lotRow('cherry', 70, 1, -104, 34, 34, 42, 7);
lotRow('cherry', 70, 1, 46, 94, 48, 42, 8);
lotRow('maple', 170, -1, -196, -116, 40, 42, 9);
lotRow('maple', 170, -1, -104, 34, 34, 42, 10);
lotRow('maple', 170, 1, -216, -116, 33, 36, 11);
lotRow('maple', 170, 1, -104, 34, 34, 36, 12);
lotRow('olive', 250, -1, -250, -116, 40, 34, 13);
lotRow('olive', 250, -1, -104, 34, 46, 34, 14);

// ---- leafy streets（剧里霍金斯的住宅街：两边都是老枫树 / 橡树，树冠罩在路上）--------
//   行道树：住宅街两侧草地里，离路边 2.6–3.6 m，每 12–17 m 一棵（避开车道、门前小路、信箱、路口）
//   后院：每块地后半截再种 2–4 棵；地与地之间的后院边界上一排树篱一样的树
function nearAnyRoad(x, z, pad, self) {
  return ROADS.some(r => r !== self && r.kind !== 'trail' && r.kind !== 'drive' && (() => {
    const hw = roadWidth(r) / 2;
    for (let i = 0; i < r.pts.length - 1; i++) if (distToSeg(x, z, r.pts[i][0], r.pts[i][1], r.pts[i + 1][0], r.pts[i + 1][1]) - hw < pad) return true;
    return r.bulb ? Math.hypot(x - r.bulb[0], z - r.bulb[1]) - r.bulb[2] < pad : false;
  })());
}
function treeSpotFree(x, z, clear = 3.2) {
  if (BUILDINGS.some(o => Math.abs(x - o.x) < o.w / 2 + clear && Math.abs(z - o.z) < o.d / 2 + clear)) return false;
  if (DRIVES.some(dv => Math.abs(x - dv.x) < dv.w / 2 + 2.2 && z > Math.min(dv.z0, dv.z1) - 2 && z < Math.max(dv.z0, dv.z1) + 2)) return false;
  if (WALKS.some(w => Math.abs(x - w.x0) < 2.2 && z > Math.min(w.z0, w.z1) - 1.5 && z < Math.max(w.z0, w.z1) + 1.5)) return false;
  if (PROPS.some(p => (p.t === 'mailbox' || p.t === 'car' || p.t === 'lamp' || p.t === 'hydrant') && Math.hypot(x - p.x, z - p.z) < 3.2)) return false;
  if (AREAS.some(a => a.r && ['lot', 'sidewalk', 'square', 'deck', 'track'].includes(a.k) && x > a.r[0] - 1.5 && x < a.r[2] + 1.5 && z > a.r[1] - 1.5 && z < a.r[3] + 1.5)) return false;
  if (YARD_TREES.some(t => Math.hypot(x - t.x, z - t.z) < 6.5)) return false;
  if (typeof POLE_LINES !== 'undefined' && POLE_LINES.some(l => l.some(([px, pz]) => Math.hypot(x - px, z - pz) < 2.6))) return false;
  return true;
}
function streetTrees(roadId, sides, from, to, seed) {
  const r = ROADS.find(q => q.id === roadId);
  const hw = roadWidth(r) / 2;
  for (const side of sides) {
    let s = 0;
    for (let i = 0; i < r.pts.length - 1; i++) {
      const [ax, az] = r.pts[i], [bx, bz] = r.pts[i + 1];
      const len = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / len, uz = (bz - az) / len, nx = -uz * side, nz = ux * side;
      for (let t = 4; t < len - 4; ) {
        const h = hash(t + s, side * 31 + seed, i);
        const off = hw + 2.6 + h * 1.0;
        const x = ax + ux * t + nx * off, z = az + uz * t + nz * off;
        const along = from == null ? 0 : (Math.abs(ux) > Math.abs(uz) ? x : z);
        const inRange = from == null || (along >= from && along <= to);
        if (inRange && Math.abs(x) < HW - 6 && Math.abs(z) < HD - 6 && !nearAnyRoad(x, z, 6, r) && treeSpotFree(x, z)) {
          YARD_TREES.push({ x, z, pine: hash(x, z, seed + 5) < 0.08, street: true });
        }
        t += 12 + hash(t, seed, side + 7) * 5;
      }
      s += len;
    }
  }
}
// 住宅街两侧 + 后院：等全镇的建筑 / 车道 / 信箱 / 路灯都摆好之后再种（见文件后面 plantTownTrees() 的调用）
function plantTownTrees() {
streetTrees('cherry', [-1, 1], null, null, 101);
streetTrees('maple', [-1, 1], null, null, 102);
streetTrees('olive', [-1], -260, 40, 103);
streetTrees('main', [1], -250, 34, 104);
streetTrees('dearborn', [-1, 1], null, null, 105);
streetTrees('elm', [-1, 1], 0, 250, 106);
streetTrees('mulberry', [-1], 60, 150, 107);
streetTrees('washington', [-1, 1], 60, 250, 108);
streetTrees('loch_nora', [-1, 1], null, null, 109);
// 后院（每块地后半截）+ 后院边界的树篱带
for (const lot of LOTS) {
  const r = rngOf(Math.floor(hash(lot.x, lot.z0, 909) * 4e9));
  const back0 = lot.side < 0 ? lot.z0 + 2 : lot.z1 - (lot.z1 - lot.z0) * 0.42;
  const back1 = lot.side < 0 ? lot.z0 + (lot.z1 - lot.z0) * 0.42 : lot.z1 - 2;
  const n = 2 + Math.floor(r() * 3);
  for (let k = 0, tries = 0; k < n && tries < 16; tries++) {
    const x = lot.x + (r() - 0.5) * (lot.w - 4), z = back0 + r() * (back1 - back0);
    if (!treeSpotFree(x, z, 2.6)) continue;
    YARD_TREES.push({ x, z, pine: r() < 0.22 });
    k++;
  }
  // 后院边界（每块地背后那条线）上隔一段一棵
  const zb = lot.side < 0 ? lot.z0 + 0.8 : lot.z1 - 0.8;
  for (let x = lot.x - lot.w / 2 + 3; x < lot.x + lot.w / 2 - 2; x += 8 + r() * 4) {
    if (r() < 0.55 && treeSpotFree(x, zb, 2.4)) YARD_TREES.push({ x, z: zb, pine: r() < 0.3 });
  }
}
}

// ---- downtown ----------------------------------------------------------------
// Tripo storefront variants by trade: hardware/auto -> b, pharmacy -> d,
// books/records/video/post -> c; the rest split a/c by id hash so no two
// neighbours share a face by construction.
const SHOP_TRIPO = {
  shop_hawkins_hardware: 'storefront_b', shop_city_pharmacy: 'storefront_d',
  shop_hawkins_video: 'storefront_c', shop_the_hawkins_post: 'storefront_c',
  shop_rich_s_auto_parts: 'storefront_b', shop_western_auto: 'storefront_b',
  shop_hunting_camping: 'storefront_b',
};
const shopTripo = id => SHOP_TRIPO[id] || ([...id].reduce((s, ch) => s + ch.charCodeAt(0), 0) % 2 ? 'storefront_a' : 'storefront_c');
function shopRow(list, face, fixed, from, depth) {
  let p = from;
  const along = face === 'N' || face === 'S' ? 'x' : 'z';
  const [fx, fz] = FACE_VEC[face];
  list.forEach(([name, w, o = {}], i) => {
    const c = p + w / 2;
    const h = o.h || (i % 3 === 1 ? 4.6 : 7.4);
    const depthC = fixed - (fx || fz) * depth / 2;
    building({
      id: o.id || 'shop_' + name.replace(/\W+/g, '_').toLowerCase(), kind: o.kind || 'shop', name, sign: o.sign ?? name,
      x: along === 'x' ? c : depthC, z: along === 'x' ? depthC : c,
      w: along === 'x' ? w - 0.2 : depth, d: along === 'x' ? depth : w - 0.2, h, face,
      floors: h > 6 ? 2 : 1, wall: o.wall || SHOP_WALLS[(i * 5 + list.length) % SHOP_WALLS.length], roof: '#4a4a48',
      awning: o.awning, landmark: o.landmark, signColor: o.signColor,
      tripo: o.tripo || (!o.landmark && (o.kind || 'shop') === 'shop' ? shopTripo(o.id || 'shop_' + name.replace(/\W+/g, '_').toLowerCase()) : undefined),
    });
    p += w;
  });
}
// north side of Main St (fronts at z = -42.5, facing south onto the square)
shopRow([
  ['Hawkins Hardware', 12, { awning: '#2f5a3a' }],
  ["Melvald's General Store", 15, { id: 'melvalds', landmark: 'melvalds', awning: '#8a2f24', wall: '#7b3f2f', sign: "MELVALD'S" }],
  ['RadioShack', 10, { wall: '#b9a98a', signColor: '#c8282a' }],
  ['Royal Furniture Co.', 14, { wall: '#9b5a40', awning: '#3b4f6a' }],
  ['The Hawk', 16, { id: 'hawk_theater', kind: 'theater', h: 8.6, wall: '#6f3d33', sign: 'HAWK' }],
  ['City Pharmacy', 11, { awning: '#2a5f6a' }],
  ['Laundry', 9, { h: 4.4, wall: '#d0c2a4' }],
], 'S', -42.5, 127, 21);
// west of Mulberry (fronts at x = 116, facing east)
shopRow([
  ['The Hawkins Post', 15, { wall: '#c8b496' }],
  ['Hunting & Camping', 12, { awning: '#4a5a2e' }],
  ["John's Hairdresser", 9, { h: 4.4 }],
  ['First Bank of Hawkins', 16, { wall: '#d6cbb5', h: 7.8, tripo: 'bank' }],
], 'E', 116, -20, 20);
// east of Washington (fronts at x = 224, facing west)
shopRow([
  ["Pam's Women's Clothing", 13, { awning: '#7a3a5a' }],
  ['Rental Solutions', 11, { h: 4.6 }],
  ['The Hideaway', 10, { wall: '#5e3a2e', h: 4.6 }],
  ['Roane County Coroner', 14, { wall: '#c8bfa8' }],
], 'W', 224, -20, 20);
// south of Oak St (fronts at z = 62, facing north)
shopRow([
  ['Town Hall', 30, { id: 'town_hall', kind: 'civic', h: 8.2, wall: '#a2604a', sign: 'TOWN HALL', tripo: 'bank' }],
  ['Water & Sewer Authority', 14, { h: 4.8, wall: '#c8b496' }],
  ['Hawkins Florist', 10, { h: 4.6, awning: '#6a2f3a' }],
  ["Enzo's", 14, { h: 4.6, wall: '#7e3f30', awning: '#2e4a2e' }],
], 'N', 62, 135, 20);

// the courthouse square: library with the clock tower, lawn, walks
building({ id: 'library', tripo: 'library', kind: 'civic', name: '霍金斯公共图书馆', sign: 'HAWKINS PUBLIC LIBRARY',
  x: 170, z: 10, w: 34, d: 24, h: 8.6, floors: 2, face: 'N', wall: '#a35b45', roof: '#3e3a36', tower: true });
AREAS.push({ k: 'square', r: [134, -23.5, 206, 44] });
AREAS.push({ k: 'sidewalk', r: [134, -23.5, 206, -20.5] }, { k: 'sidewalk', r: [134, 41, 206, 44] },
  { k: 'sidewalk', r: [134, -23.5, 137, 44] }, { k: 'sidewalk', r: [203, -23.5, 206, 44] },
  { k: 'sidewalk', r: [168.5, -20.5, 171.5, -2] });
AREAS.push({ k: 'sidewalk', r: [124, -42.5, 220, -36.5] });   // north row
AREAS.push({ k: 'sidewalk', r: [116, -26, 122, 46] });       // west row
AREAS.push({ k: 'sidewalk', r: [218, -26, 224, 46] });       // east row
AREAS.push({ k: 'sidewalk', r: [134, 56, 206, 62] });        // south row
const downtownCars = [[142, -26, 0], [151, -26, 0], [166, -26, 0], [188, -26, 0], [199, -26, 0],
  [131.5, -2, Math.PI / 2], [131.5, 20, Math.PI / 2], [208.5, 4, -Math.PI / 2], [208.5, 30, -Math.PI / 2],
  [150, 46.5, Math.PI], [181, 46.5, Math.PI], [176, -33.5, 0], [196, -33.5, 0], [140, -33.5, 0]];
downtownCars.forEach(([x, z, rot], i) => PROPS.push({ t: 'car', x, z, rot, color: (i * 3) % 8, model: i % 4 === 2 ? 'wagon' : i % 5 === 3 ? 'truck' : 'sedan' }));
for (let x = 130; x <= 216; x += 14) PROPS.push({ t: 'lamp', x, z: -37.2 });
for (let z = -16; z <= 44; z += 14) { PROPS.push({ t: 'lamp', x: 121.3, z }); PROPS.push({ t: 'lamp', x: 218.7, z }); }
for (let x = 140; x <= 204; x += 16) { PROPS.push({ t: 'lamp', x, z: -21.3 }); PROPS.push({ t: 'lamp', x, z: 42.3 }); PROPS.push({ t: 'lamp', x, z: 56.7 }); }
PROPS.push({ t: 'bench', x: 158, z: -17, rot: 0 }, { t: 'bench', x: 182, z: -17, rot: 0 }, { t: 'bench', x: 158, z: 37, rot: Math.PI }, { t: 'bench', x: 182, z: 37, rot: Math.PI });
PROPS.push({ t: 'flag', x: 176, z: -9 });
YARD_TREES.push({ x: 142, z: -15 }, { x: 198, z: -15 }, { x: 142, z: 36 }, { x: 198, z: 36 }, { x: 143, z: 11 }, { x: 197, z: 11 });
PROPS.push({ t: 'hydrant', x: 122.8, z: -24 }, { t: 'hydrant', x: 217.4, z: 45 }, { t: 'trash', x: 135, z: -38.5 }, { t: 'trash', x: 205, z: -38.5 }, { t: 'phone', x: 120.6, z: 30 });

// church on Main + Elm
building({ id: 'church', tripo: 'church', kind: 'church', name: '霍金斯长老会教堂', x: 74, z: 2, w: 13, d: 24, h: 7.2, face: 'N', wall: '#efece2', roof: '#3a3a3c', steeple: true });
AREAS.push({ k: 'lot', r: [48, -16, 64, 20] });

// ---- Main St east of Washington：小镇的商业街（剧里十一偷 Eggo 的 Bradley's Big Buy 超市就在这种街上）----
//   北边：超市 + 门前停车场；南边：一排一层的小店（录像带店、汽配、五金、冰淇淋）
building({ id: 'bradleys', tripo: 'supermarket', kind: 'shop', name: "Bradley's Big Buy", sign: "BRADLEY'S BIG BUY", x: 300, z: -74, w: 40, d: 24, h: 6.2, face: 'S', wall: '#d8ccae', roof: '#5a5856', signColor: '#c8282a', awning: '#b03028' });
AREAS.push({ k: 'lot', r: [276, -61, 324, -38] }, { k: 'sidewalk', r: [278, -62.5, 322, -61] });
[[282, -52], [288, -44], [297, -52], [309, -44], [316, -52]].forEach(([x, z], i) => PROPS.push({ t: 'car', x, z, rot: i % 2 ? 0 : Math.PI, color: (i * 3 + 2) % 8, model: i === 2 ? 'wagon' : i === 4 ? 'truck' : 'sedan' }));
PROPS.push({ t: 'trash', x: 279, z: -63.5 }, { t: 'phone', x: 322, z: -63.5 });
shopRow([
  ['Hawkins Video', 11, { h: 4.4, wall: '#c8b496', awning: '#2a4a7a' }],
  ["Rich's Auto Parts", 13, { h: 4.6, wall: '#9aa0a2' }],
  ['Western Auto', 14, { h: 5.2, wall: '#b84a36', signColor: '#c8282a' }],
  ['Dari-Delite', 10, { h: 4.0, wall: '#efe8d8', awning: '#c8282a', signColor: '#c8282a' }],
  ['Hawkins Barber', 8, { h: 4.0, wall: '#d0c2a4' }],
], 'N', -18.5, 256, 15);
AREAS.push({ k: 'sidewalk', r: [256, -23.5, 312, -18.5] });
for (let x = 262; x <= 310; x += 16) PROPS.push({ t: 'lamp', x, z: -21.6 });
[[268, -26, 0], [287, -26, 0], [303, -26, 0]].forEach(([x, z, rot], i) => PROPS.push({ t: 'car', x, z, rot, color: (i * 5 + 4) % 8, model: 'sedan' }));
// 加油站 / 修车铺（Main 和 Quarry Rd 路口）
building({ id: 'hawkins_garage', tripo: 'storefront_b', kind: 'shop', name: 'Hawkins Auto Repair', sign: 'AUTO REPAIR', x: 352, z: -6, w: 18, d: 12, h: 4.6, face: 'N', wall: '#c9c4b6', roof: '#5a5856' });
AREAS.push({ k: 'lot', r: [338, -22, 368, -12.5] });
PROPS.push({ t: 'car', x: 344, z: -17, rot: Math.PI / 2, color: 5, model: 'truck' }, { t: 'car', x: 360, z: -17, rot: Math.PI / 2, color: 1, model: 'sedan' });

// police station: one floor brick, flagpole, lot with the Blazer
building({ id: 'police_station', tripo: 'police_station', kind: 'civic', name: '霍金斯警局', sign: 'HAWKINS POLICE',
  x: 106, z: 110, w: 18, d: 26, h: 4.2, face: 'E', wall: '#8e5440', roof: '#444240' });
AREAS.push({ k: 'lot', r: [92, 126, 121, 150] });
PROPS.push({ t: 'flag', x: 119, z: 100 });
PROPS.push({ t: 'car', x: 98, z: 132, rot: Math.PI / 2, color: 9, model: 'blazer' },
  { t: 'car', x: 98, z: 138, rot: Math.PI / 2, color: 10, model: 'sedan' }, { t: 'car', x: 98, z: 144, rot: Math.PI / 2, color: 10, model: 'sedan' });

// fire station: south of the police lot on Mulberry, apron facing east
building({ id: 'fire_station', tripo: 'fire_station', kind: 'civic', name: '霍金斯消防站', sign: 'HAWKINS FIRE DEPT',
  x: 106, z: 168, w: 18, d: 26, h: 9, face: 'E', wall: '#8e4436', roof: '#3a3a3c' });
AREAS.push({ k: 'lot', r: [116, 152, 127, 184] });
PROPS.push({ t: 'hydrant', x: 120, z: 150 });

// funeral home (Washington St)
building({ id: 'funeral_home', tripo: 'house_colonial', kind: 'house', name: '霍金斯殡仪馆', sign: 'FUNERAL HOME', x: 238, z: 112, w: 16, d: 13, h: 6, floors: 2, face: 'W', wall: '#f0ede2', roof: '#33302e', porch: true });
AREAS.push({ k: 'lot', r: [222, 124, 250, 146] });

// ---- schools -----------------------------------------------------------
building({ id: 'middle_school', landmark: 'middle_school', kind: 'school', name: '霍金斯中学', sign: 'HAWKINS MIDDLE SCHOOL',
  x: 300, z: 247, w: 92, d: 28, h: 7.6, floors: 2, face: 'N', wall: '#9a5a40', roof: '#4a4846' });
building({ id: 'school_gym', kind: 'civic', name: '体育馆', x: 372, z: 252, w: 30, d: 36, h: 9.4, face: 'N', wall: '#8e543e', roof: '#5a5856' });
building({ id: 'high_school', tripo: 'school', kind: 'school', name: '霍金斯高中', sign: 'HAWKINS HIGH SCHOOL', x: 432, z: 242, w: 44, d: 26, h: 7.6, floors: 2, face: 'N', wall: '#a8664a', roof: '#4a4846' });
AREAS.push({ k: 'lot', r: [250, 205, 350, 227] }, { k: 'lot', r: [408, 205, 456, 222] }, { k: 'sidewalk', r: [252, 227, 348, 233] });
AREAS.push({ k: 'track', r: [254, 290, 366, 346] });
PROPS.push({ t: 'goal', x: 260, z: 318, rot: Math.PI / 2 }, { t: 'goal', x: 360, z: 318, rot: Math.PI / 2 });
PROPS.push({ t: 'bleachers', x: 310, z: 284, rot: 0 }, { t: 'flag', x: 300, z: 230 });
PROPS.push({ t: 'bus', x: 335, z: 216, rot: Math.PI / 2 }, { t: 'bus', x: 323, z: 216, rot: Math.PI / 2 });
[[258, 210], [266, 222], [276, 210], [290, 222], [418, 210], [430, 210], [444, 218]].forEach(([x, z], i) => PROPS.push({ t: 'car', x, z, rot: Math.PI / 2, color: (i * 5 + 1) % 8, model: 'sedan' }));
PROPS.push({ t: 'bikerack', x: 286, z: 231, rot: 0 });

// ---- woods north: Mirkwood, Loch Nora, the Byers' -----------------------
building({ id: 'harrington_house', tripo: 'house_colonial', kind: 'house', name: '哈灵顿家', x: -120, z: -112, w: 20, d: 12.5, h: 6.2, floors: 2, face: 'N', wall: '#c9b79c', roof: '#3c3834', porch: false });
building({ id: 'harrington_garage', kind: 'garage', x: -103, z: -114, w: 8, d: 9, h: 3, face: 'N', wall: '#c9b79c', roof: '#3c3834' });
DRIVES.push({ x: -103, z0: -129, z1: -118.5, w: 5 });
AREAS.push({ k: 'deck', r: [-130, -99, -109, -84] }, { k: 'water', pool: true, r: [-127, -95, -113, -88] });
PROPS.push({ t: 'car', x: -103, z: -124, rot: Math.PI, color: 11, model: 'bmw' });
const LOCH_TRIPO = { loch_a: 'house_colonial', loch_b: 'house_splitlevel', loch_c: 'house_colonial', loch_d: 'house_capecod' };
for (const [x, z, face, id] of [[-142, -190, 'E', 'loch_a'], [-98, -184, 'W', 'loch_b'], [-60, -244, 'S', 'loch_c'], [-200, -256, 'S', 'loch_d']]) {
  const r = rngOf(Math.floor(hash(x, z, 77) * 4e9));
  const side = face === 'E' || face === 'W';
  building({ id, tripo: LOCH_TRIPO[id], kind: 'house', x, z, w: side ? 12 : 17, d: side ? 17 : 12, h: 6, floors: 2, face, wall: HOUSE_WALLS[Math.floor(r() * 12)], roof: HOUSE_ROOFS[Math.floor(r() * 7)], porch: true });
  PROPS.push({ t: 'mailbox', x: x + FACE_VEC[face][0] * 16 + (side ? 0 : 5), z: z + FACE_VEC[face][1] * 16 + (side ? 5 : 0), rot: FACE_ROT[face] });
}
for (const [x, z] of [[-134, -98], [-104, -96], [-142, -130], [-136, -150]]) YARD_TREES.push({ x, z, pine: x < -120 });

building({ id: 'byers_house', landmark: 'byers_house', kind: 'house', name: '拜尔斯家', x: -452, z: -336, w: 13, d: 9, h: 3.0, face: 'S', wall: '#8a6a4e', roof: '#4a3f36', porch: true, worn: true, doorOff: 1.5 });
building({ id: 'byers_shed', kind: 'shed', name: '工具棚', x: -432, z: -350, w: 4.2, d: 4.8, h: 2.5, face: 'W', wall: '#6e5640', roof: '#4e4a44' });
PROPS.push({ t: 'car', x: -446, z: -316, rot: 0.2, color: 12, model: 'pinto' }, { t: 'mailbox', x: -436, z: -268, rot: 0 });
PROPS.push({ t: 'castle_byers', x: -490, z: -384, rot: 0.4 });
PROPS.push({ t: 'streetsign', x: -291, z: -244, text1: 'CORNWALLIS', text2: 'KERLEY' });
PROPS.push({ t: 'bike', x: -311, z: -226, rot: 1.2 });

// ---- lab --------------------------------------------------------------
building({ id: 'hawkins_lab', landmark: 'hawkins_lab', kind: 'lab', name: '霍金斯国家实验室', sign: 'HAWKINS NATIONAL LABORATORY',
  x: -470, z: 262, w: 64, d: 40, h: 14, floors: 4, face: 'E', wall: '#a39a8a', roof: '#5a5854' });
building({ id: 'lab_annex', kind: 'lab', x: -472, z: 316, w: 38, d: 18, h: 7.5, floors: 2, face: 'E', wall: '#9a9282', roof: '#5a5854' });
building({ id: 'lab_booth', kind: 'shed', x: -380, z: 260, w: 3.2, d: 3.6, h: 2.6, face: 'E', wall: '#cfcabd', roof: '#5a5854' });
AREAS.push({ k: 'lot', r: [-432, 232, -392, 300] }, { k: 'lot', r: [-392, 264, -372, 276] });
export const FENCES = [
  // chain-link with barbed top around the lab; the gaps are the gates
  { t: 'chain', pts: [[-372, 265], [-372, 190], [-540, 190], [-540, 350], [-464, 350]] },
  { t: 'chain', pts: [[-455, 350], [-372, 350], [-372, 275]] },
];
PROPS.push({ t: 'barrier', x: -372, z: 270, rot: Math.PI / 2 }, { t: 'labsign', x: -350, z: 280, rot: Math.PI / 2 });
[[-426, 240], [-426, 247], [-426, 254], [-404, 284], [-404, 292]].forEach(([x, z], i) => PROPS.push({ t: 'car', x, z, rot: Math.PI / 2, color: i % 2 ? 13 : 14, model: i === 3 ? 'van' : 'sedan' }));
PROPS.push({ t: 'culvert', x: -458, z: 375, rot: 0 });
PROPS.push({ t: 'dish', x: -510, z: 222 });

// ---- Benny's ---------------------------------------------------------
building({ id: 'bennys', tripo: 'diner', kind: 'diner', name: '本尼汉堡', sign: "BENNY'S BURGERS", x: -283, z: 402, w: 10, d: 16, h: 3.6, face: 'W', wall: '#d7cdb8', roof: '#5a4a3e', signColor: '#c9302c' });
AREAS.push({ k: 'gravel', r: [-303, 386, -288, 420] });
PROPS.push({ t: 'car', x: -296, z: 414, rot: Math.PI, color: 3, model: 'truck' }, { t: 'pylon_sign', x: -302, z: 389, text1: "BENNY'S", text2: 'BURGERS' });

// ---- Hopper's trailer + pond ----------------------------------------------
building({ id: 'hopper_trailer', landmark: 'hopper_trailer', kind: 'trailer', name: '霍普的拖车', x: 172, z: -206, w: 15, d: 4.6, h: 3.0, face: 'S', wall: '#d9d2bb', roof: '#a8a294' });
AREAS.push({ k: 'water', e: [222, -226, 36, 24] });
AREAS.push({ k: 'gravel', r: [180, -200, 197, -186] });
PROPS.push({ t: 'car', x: 189, z: -194, rot: 0.5, color: 9, model: 'blazer' });
PROPS.push({ t: 'dock', x: 190, z: -222, rot: Math.PI / 2 });

// ---- quarry ----------------------------------------------------------
export const QUARRY = { x: 420, z: -330, rx: 62, rz: 44, depth: 16, water: -12.5 };
AREAS.push({ k: 'rock', e: [420, -330, 74, 55] }, { k: 'gravel', r: [396, -270, 424, -252] });
PROPS.push({ t: 'warn_sign', x: 404, z: -277, rot: 0 });
export const WATERS = [
  { x: QUARRY.x, z: QUARRY.z, rx: QUARRY.rx * 0.6, rz: QUARRY.rz * 0.6, y: QUARRY.water },
  { x: 222, z: -226, rx: 36, rz: 24, y: -0.45 },
];
export function heightOffset(x, z) {
  let h = 0;
  const q = QUARRY;
  const qd = Math.hypot((x - q.x) / q.rx, (z - q.z) / q.rz);
  if (qd < 1.08) {
    // a stepped limestone pit: steep wall, a bench, flat floor
    const t = Math.min(1, Math.max(0, (1.08 - qd) / 0.14));
    const bench = qd < 0.82 ? Math.min(1, (0.82 - qd) / 0.08) : 0;
    const floor = qd < 0.55 ? Math.min(1, (0.55 - qd) / 0.06) : 0;
    h -= q.depth * (0.42 * t + 0.33 * bench + 0.25 * floor);
  }
  const pd = ((x - 222) / 36) ** 2 + ((z + 226) / 24) ** 2;
  if (pd < 1.15) h -= 1.4 * Math.min(1, (1.15 - pd) / 0.4);
  return h;
}

// ---- farm -------------------------------------------------------------
building({ id: 'merrill_farmhouse', tripo: 'house_farmhouse', kind: 'house', name: '梅里尔农场', x: -14, z: 345, w: 12, d: 10, h: 5.6, floors: 2, face: 'N', wall: '#ece6d6', roof: '#4a4440', porch: true });
building({ id: 'merrill_barn', kind: 'barn', x: 30, z: 362, w: 16, d: 24, h: 6.2, face: 'W', wall: '#8a2e24', roof: '#4a4440' });
building({ id: 'merrill_silo', kind: 'silo', x: 46, z: 350, w: 6, d: 6, h: 13, face: 'W', wall: '#9a9a92', roof: '#6a6a66' });
AREAS.push({ k: 'pumpkin', r: [-150, 368, -32, 450] }, { k: 'field', r: [56, 300, 236, 452] }, { k: 'field', r: [-250, 290, -170, 452] }, { k: 'gravel', r: [-6, 328, 24, 342] });
PROPS.push({ t: 'cellar', x: -26, z: 355, rot: 0 }, { t: 'car', x: 14, z: 335, rot: 1.3, color: 3, model: 'truck' }, { t: 'mailbox', x: 4, z: 256, rot: Math.PI });
PROPS.push({ t: 'hay', x: 46, z: 380 }, { t: 'hay', x: 50, z: 384 }, { t: 'hay', x: 44, z: 388 });
for (let z = 296; z < 452; z += 9) YARD_TREES.push({ x: -160 + (hash(z, 1) - 0.5) * 3, z, pine: hash(z, 2) < 0.2 });
for (let x = -140; x < 236; x += 11) if (x < -40 || x > 50) YARD_TREES.push({ x, z: 456 + (hash(x, 3) - 0.5) * 2 });

// ---- east edge: welcome sign, gas station -------------------------------
PROPS.push({ t: 'welcome', x: 470, z: -41, rot: 0 });
// roadside motel on State Rd 7, doors facing the highway
building({ id: 'motel', tripo: 'motel', kind: 'shop', name: 'Hawkins Motel', sign: 'MOTEL', x: 495, z: -120, w: 16, d: 40, h: 4.4, face: 'E', wall: '#d8cbb0', roof: '#33302e' });
AREAS.push({ k: 'lot', r: [504, -142, 512, -98] });
PROPS.push({ t: 'pylon_sign', x: 509, z: -96, text1: 'MOTEL', text2: 'VACANCY' });
// town water tower landmark on the east edge
building({ id: 'water_tower', tripo: 'water_tower', kind: 'civic', name: '霍金斯水塔', x: 468, z: -110, w: 12, d: 12, h: 24, face: 'S', wall: '#5a6068', roof: '#4a5058' });
building({ id: 'gas_station', tripo: 'gas_station', kind: 'shop', name: 'Gas', sign: 'GAS  FOOD', x: 545, z: -58, w: 12, d: 9, h: 3.8, face: 'W', wall: '#e2dccb', roof: '#6a6a66' });
AREAS.push({ k: 'lot', r: [527, -72, 539, -40] });
// canopy + pumps come with the Tripo gas_station GLB; no procedural props here

// ---- utility poles along the roads -------------------------------------
export const POLE_LINES = [];
function blockedPole(x, z) {
  return BUILDINGS.some(b => Math.abs(x - b.x) < b.w / 2 + 2 && Math.abs(z - b.z) < b.d / 2 + 2)
    || DRIVES.some(dv => Math.abs(x - dv.x) < dv.w / 2 + 1.2 && z > Math.min(dv.z0, dv.z1) - 1 && z < Math.max(dv.z0, dv.z1) + 1)
    || AREAS.some(a => a.r && (a.k === 'sidewalk' || a.k === 'lot') && x > a.r[0] - 1 && x < a.r[2] + 1 && z > a.r[1] - 1 && z < a.r[3] + 1);
}
function poleLine(roadId, side, spacing = 42, offset = 1.4) {
  const r = ROADS.find(q => q.id === roadId);
  const half = roadWidth(r) / 2 + offset;
  let line = [];
  let carry = 0;
  for (let i = 0; i < r.pts.length - 1; i++) {
    const [ax, az] = r.pts[i], [bx, bz] = r.pts[i + 1];
    const len = Math.hypot(bx - ax, bz - az);
    const ux = (bx - ax) / len, uz = (bz - az) / len;
    const nx = -uz * side, nz = ux * side;
    for (let s = carry; s < len; s += spacing) {
      const x = ax + ux * s + nx * half, z = az + uz * s + nz * half;
      if (blockedPole(x, z) || Math.abs(x) > HW - 2 || Math.abs(z) > HD - 2) { if (line.length > 1) POLE_LINES.push(line); line = []; continue; }
      line.push([x, z]);
    }
    carry = (spacing - ((len - carry) % spacing)) % spacing;
  }
  if (line.length > 1) POLE_LINES.push(line);
}
poleLine('main', 1, 40, 2.2);
poleLine('kerley', 1, 44);
poleLine('cornwallis', -1, 44);
poleLine('randolph', 1, 44);
poleLine('olive', 1, 42);
poleLine('highway', 1, 46, 3);
poleLine('elm_n', 1, 42);
poleLine('cherry', -1, 38, 1.6);
poleLine('maple', 1, 38, 1.6);
poleLine('school', -1, 40, 1.6);
// 行道树 / 后院树（所有建筑、车道、信箱、路灯都已经定下来）
plantTownTrees();

// ===========================================================================
//  RASTERS: road tiles, forest tiles
// ===========================================================================
function distToSeg(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const L = dx * dx + dz * dz;
  let t = L ? ((px - ax) * dx + (pz - az) * dz) / L : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * dx), pz - (az + t * dz));
}
export function roadDist(x, z, filter) {
  let best = Infinity, which = null;
  for (const r of ROADS) {
    if (filter && !filter(r)) continue;
    const hw = roadWidth(r) / 2;
    if (!r._bb) {
      const xs = r.pts.map(p => p[0]).concat(r.bulb ? [r.bulb[0] - r.bulb[2], r.bulb[0] + r.bulb[2]] : []);
      const zs = r.pts.map(p => p[1]).concat(r.bulb ? [r.bulb[1] - r.bulb[2], r.bulb[1] + r.bulb[2]] : []);
      r._bb = [Math.min(...xs) - hw, Math.min(...zs) - hw, Math.max(...xs) + hw, Math.max(...zs) + hw];
    }
    const bb = r._bb;
    if (Math.max(bb[0] - x, x - bb[2], bb[1] - z, z - bb[3]) > best) continue;
    for (let i = 0; i < r.pts.length - 1; i++) {
      const d = distToSeg(x, z, r.pts[i][0], r.pts[i][1], r.pts[i + 1][0], r.pts[i + 1][1]) - hw;
      if (d < best) { best = d; which = r; }
    }
    if (r.bulb) {
      const d = Math.hypot(x - r.bulb[0], z - r.bulb[1]) - r.bulb[2];
      if (d < best) { best = d; which = r; }
    }
  }
  return { d: best, road: which };
}

let forestGrid = null;
let tileRoadD = null, tileRoad = null;   // per tile: distance to the nearest road edge, and which road
function buildForestGrid() {
  forestGrid = new Uint8Array(COLS * ROWS);
  tileRoadD = new Float32Array(COLS * ROWS);
  tileRoad = new Array(COLS * ROWS);
  for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) {
    const x = (i + 0.5) * TILE - HW, z = (j + 0.5) * TILE - HD;
    const { d, road } = roadDist(x, z, r => r.kind !== 'trail');
    tileRoadD[j * COLS + i] = d; tileRoad[j * COLS + i] = road;
    let open = OPEN.some(s => inShape(s, x, z));
    if (!open) {
      const margin = road && (road.kind === 'highway' ? 7 : road.kind === 'county' ? 3.5 : road.kind === 'main' ? 6 : 1.8);
      if (d < margin) open = true;
    }
    forestGrid[j * COLS + i] = open ? 0 : 1;
  }
}
export function isForestAt(x, z) {
  if (!forestGrid) buildForestGrid();
  const i = Math.floor((x + HW) / TILE), j = Math.floor((z + HD) / TILE);
  if (i < 0 || j < 0 || i >= COLS || j >= ROWS) return true;
  return forestGrid[j * COLS + i] === 1;
}

// ===========================================================================
//  R4 TOWN RELIEF (user: Hawkins must not look like a flat plane)
//  Lawn swells, roadside drainage swales, forest-edge banks. forest-terrain.js
//  samples townHeight once per terrain vertex (4 m grid); every placement then
//  follows it through surfaceY -> terrain.heightAt, so nothing has its own height
//  function. Road / paved tiles stay exactly flat (forest-terrain flattens them).
//  Buildings, drives, walks, lots, sidewalks, square, track, big props, the lab
//  fence, pond and quarry are masked flat with a margin of one terrain cell (4 m)
//  so no 4 m triangle can lift ground through a slab, wall foot or decal.
// ===========================================================================
export const RELIEF = {
  lawnAmp: 1.7,          // R5 (was 1.0): lawn wave ~ -1.2..+1.5 m, wavelengths ~27-70 m, slopes ~5-12 deg
  swellAmp: 1.0,         // R5 (was 0.5): + long swell (~210-260 m) only > 18 m from a road
  bank: 2.0,             // R8 (was 0.45 inside the 6 m coverage falloff): signed treeline rise / sink on the distance-to-treeline field
  bankAt: 3, bankBand: 15,   // R8: bell centred 3 m inside the treeline, +-15 m wide (max slope ~11 deg)
  ditch: { highway: 0.38, county: 0.32, street: 0.24, gravel: 0.12, dirt: 0.10 },   // main: none (curbs / sidewalks)
  ditchIn: 2.5, ditchMid: 4.5, ditchOut: 8.0,   // m from the road edge
  roadFade: [3.5, 8],    // R8 (was [5, 12]): lawn relief reaches the verge -> cut / fill banks in the first terrain cell off the road
  flatMargin: 4.2,       // >= one terrain cell
  buildingFade: 5,       // R8 (was 8): house terraces own the ground next to the houses now
  pad: [0.6, 1.5],       // R10 (R8 0.45-1.1): house terraces above street / lawn (m), per lot, + tilt.pad x block tilt
  padMax: 1.8,           // R10 terrace cap (bank grade ~1.5 x 1.8 / padFade ~ 22 deg)
  padFade: 6.5,          // R10 (R8 4.5): terrace bank run past the flat margin (taller pads, same ~15-25 deg)
  // R10 block tilt (user: the street lawns were still flat): a slow signed field lifts the lawn on one side of a street
  // and drops it on the other, so every residential street reads as cut into a hillside; roads stay pinned at 0
  // (cut / fill bank within road[0..1] m of the edge), terraces follow it (pad), flat areas / water are masked as before.
  tilt: { amp: 1.9, pad: 0.7, road: [3.0, 15.0], wheeler: [26, 30], kind: { main: 0.45, highway: 0.5, county: 0.7 } },
  padFront: 4.6,         // R8 front-yard terrace box ends this far off the street edge (flat margin then runs to the verge)
  mound: { cell: 44, p: 0.62, amp: [1.5, 2.6], hollow: [1.0, 1.7], slope: 0.17 },   // R8 sparse lawn knolls / hollows: amp / radius <= slope (max grade 1.54 * 0.17 ~ 15 deg)
};
// R8 hand-placed knolls (+) / hollows (-) along the route out of the Wheelers' (Maple St west end) and on
// the empty lots further east. a = height (m), r = compact radius (m). Each one is validated like the
// procedural ones (clear of houses, drives, flat areas, roads, woods) and logged in reliefInfo().
const RELIEF_FEATURES = [
  { id: 'wheeler_west_knoll', x: -216, z: 138, a: 2.6, r: 16 },
  { id: 'culdesac_hollow', x: -244, z: 146, a: -1.6, r: 11 },
  { id: 'maple_sw_knoll', x: -238, z: 199, a: 2.4, r: 14 },
  { id: 'maple_133_knoll', x: -133, z: 197, a: 2.4, r: 14 },
  { id: 'maple_52n_knoll', x: -52, z: 141, a: 2.2, r: 13 },
  { id: 'maple_40s_hollow', x: -44, z: 197, a: -1.5, r: 10 },
  { id: 'maple_12s_knoll', x: -12, z: 195, a: 2.6, r: 15 },
];
const FLAT_AREAS = new Set(['lot', 'sidewalk', 'gravel', 'deck', 'track', 'square', 'water', 'rock']);
const SMALL_PROPS = new Set(['mailbox', 'hydrant', 'lamp', 'flag', 'warn_sign', 'pole']);
const rSmooth = t => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const R8_INFO = { pads: 0, padRange: [0, 0], mounds: [], features: [], rejected: [], dress: [] };
export const reliefInfo = () => R8_INFO;
export const reliefDress = () => R8_INFO.dress;   // R8 rocks / shrubs on knolls + treeline banks: {k, x, z, s, rot}
export function makeTownRelief() {
  if (!forestGrid) buildForestGrid();
  const CELL = 2, NX = W / CELL + 1, NZ = D / CELL + 1;
  let keep = new Float32Array(NX * NZ).fill(1);
  let padH = new Float32Array(NX * NZ);            // R8 terrace height field (max over lots)
  let padKeep = new Float32Array(NX * NZ).fill(1); // R8 terraces never lift flat areas / water
  const span = (lo, hi, n) => [Math.max(0, Math.floor(lo / CELL)), Math.min(n - 1, Math.ceil(hi / CELL))];
  let target = keep;
  const stamp = (x0, z0, x1, z1, R, dist) => {
    const [i0, i1] = span(x0 - R + HW, x1 + R + HW, NX), [j0, j1] = span(z0 - R + HD, z1 + R + HD, NZ);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const w = dist(i * CELL - HW, j * CELL - HD), k = j * NX + i;
      if (w < target[k]) target[k] = w;
    }
  };
  const rect = (ax, az, bx, bz, margin, fade) => {
    const x0 = Math.min(ax, bx), x1 = Math.max(ax, bx), z0 = Math.min(az, bz), z1 = Math.max(az, bz);
    stamp(x0, z0, x1, z1, margin + fade, (x, z) => rSmooth((Math.hypot(Math.max(x0 - x, x - x1, 0), Math.max(z0 - z, z - z1, 0)) - margin) / fade));
  };
  const seg = (ax, az, bx, bz, margin, fade) =>
    stamp(Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz), margin + fade,
      (x, z) => rSmooth((distToSeg(x, z, ax, az, bx, bz) - margin) / fade));
  const ellipse = (cx, cz, rx, rz, inner, outer) =>
    stamp(cx - rx * outer, cz - rz * outer, cx + rx * outer, cz + rz * outer, 0,
      (x, z) => rSmooth((Math.hypot((x - cx) / rx, (z - cz) / rz) - inner) / (outer - inner)));
  const M = RELIEF.flatMargin;
  for (const b of BUILDINGS) rect(b.x - b.w / 2, b.z - b.d / 2, b.x + b.w / 2, b.z + b.d / 2, M, RELIEF.buildingFade);
  for (const dv of DRIVES) rect(dv.x - dv.w / 2, dv.z0, dv.x + dv.w / 2, dv.z1, M, 3.5);
  for (const wk of WALKS) rect(Math.min(wk.x0, wk.x1) - 0.6, wk.z0, Math.max(wk.x0, wk.x1) + 0.6, wk.z1, M, 3);
  const flatAreas = () => {
    for (const a of AREAS) {
      if (a.r && FLAT_AREAS.has(a.k)) rect(a.r[0], a.r[1], a.r[2], a.r[3], M, a.k === 'track' || a.k === 'square' ? 9 : 6);   // R5: fade 4 -> 6/9 (larger lawnAmp + swell)
      else if (a.e && (a.k === 'water' || a.k === 'rock')) ellipse(a.e[0], a.e[1], a.e[2], a.e[3], 1.05, 1.5);
    }
    ellipse(QUARRY.x, QUARRY.z, QUARRY.rx, QUARRY.rz, 1.12, 1.6);
  };
  flatAreas();
  for (const p of PROPS) if (p.x != null && !SMALL_PROPS.has(p.t)) rect(p.x, p.z, p.x, p.z, p.t === 'car' ? M + 0.6 : M, 6);   // R5: fade 3.5 -> 6 (castle_byers bank hit 24 deg)
  for (const f of FENCES) for (let i = 0; i < f.pts.length - 1; i++) seg(f.pts[i][0], f.pts[i][1], f.pts[i + 1][0], f.pts[i + 1][1], M, 5);
  // R8 terrace mask: flat areas, water, quarry and fences keep their own level
  target = padKeep;
  flatAreas();
  for (const f of FENCES) for (let i = 0; i < f.pts.length - 1; i++) seg(f.pts[i][0], f.pts[i][1], f.pts[i + 1][0], f.pts[i + 1][1], 1.5, 4);
  target = keep;

  // ---- R10 block tilt: two slow sines (~140 m across the E-W streets, ~390 m diagonal), clamped to +-1, faded out
  // round the Wheelers' (spawn / act1 set keeps its R9 ground)
  const WH = BUILDINGS.find(b => b.id === 'wheeler_house');
  const tiltAt = (x, z) => {
    const T = RELIEF.tilt;
    if (!T || !T.amp) return 0;
    const t = 0.62 * Math.sin(z * 0.045 + 0.8 * Math.sin(x * 0.012) + 0.6) + 0.48 * Math.sin(x * 0.016 - z * 0.008 + 1.9);
    const wf = WH ? rSmooth((Math.hypot(x - WH.x, z - WH.z) - T.wheeler[0]) / T.wheeler[1]) : 1;
    return T.amp * Math.max(-1, Math.min(1, t)) * wf;
  };
  R8_INFO.tilt = { ...RELIEF.tilt };
  // ---- R8 house terraces: every lot house (+ its garage) sits on a flat pad 0.45-1.1 m above street level,
  // flat for one terrain cell (4.2 m) round the footprint so no wall foot floats or sinks, then a bank of
  // padFade m down to the lawn / verge. Drives and front walks ramp up it (their decals are subdivided).
  // Parked cars on the drives are pitched to the ground (hawkins-world loadVehicleGLBs).
  {
    const PM = RELIEF.flatMargin, PF = RELIEF.padFade, R = PM + PF + PM;
    const C = [];
    for (const lot of LOTS) {
      const hb = lot.house;
      if (!hb) continue;
      const parts = BUILDINGS.filter(b => b === hb || b.parent === hb.id || b.id === hb.id + '_garage');
      const wide = hb.tripo === 'house_ranch' || hb.tripo === 'house_splitlevel' ? 3.5 : 0;   // GLB carries its own garage
      const boxes = parts.map(q => { const e = q === hb ? wide : 0; return [q.x - q.w / 2 - e, q.z - q.d / 2, q.x + q.w / 2 + e, q.z + q.d / 2]; });
      const hp = hb.id === 'wheeler_house' ? 0.9 : Math.min(RELIEF.padMax, Math.max(0.35,   // R10: + block tilt at the house
        RELIEF.pad[0] + (RELIEF.pad[1] - RELIEF.pad[0]) * hash(lot.x, lot.side * 7 + lot.z0, 81) + RELIEF.tilt.pad * tiltAt(hb.x, hb.z)));
      // corner lots: a side road inside the flat margin (its paved tiles are pinned at 0) -> street level
      const nearRoad = boxes.some(([x0, z0, x1, z1]) => { for (let u = 0; u <= 4; u++) for (let v = 0; v <= 4; v++) if (roadDist(x0 + (x1 - x0) * u / 4, z0 + (z1 - z0) * v / 4).d < PM + 2.5) return true; return false; });
      const roadHalf = roadWidth(ROADS.find(q => q.id === lot.street)) / 2, edge = (lot.side < 0 ? lot.z1 : lot.z0);
      const fx0 = Math.min(...boxes.map(b => b[0])) - 1, fx1 = Math.max(...boxes.map(b => b[2])) + 1;
      const fz = edge + lot.side * RELIEF.padFront, hz = lot.side < 0 ? hb.z + hb.d / 2 : hb.z - hb.d / 2;
      const yard = [fx0, Math.min(fz, hz), fx1, Math.max(fz, hz)];
      C.push({ lot, hb, parts, boxes, yard, hp, on: !nearRoad, why: nearRoad ? 'road' : null });
    }
    const owner = new Map();
    for (const c of C) for (const p of c.parts) owner.set(p, c);
    const near = (A, bx) => A.some(([x0, z0, x1, z1]) => bx[2] > x0 - R && bx[0] < x1 + R && bx[3] > z0 - R && bx[1] < z1 + R);
    const boxOf = o => [o.x - o.w / 2, o.z - o.d / 2, o.x + o.w / 2, o.z + o.d / 2];
    // a terrace bank must not run under a building that stays at street level (shops, sheds, skipped lots)
    for (let pass = 0, changed = true; changed && pass < 6; pass++) {
      changed = false;
      for (const c of C) {
        if (!c.on) continue;
        const hit = BUILDINGS.find(o => { const oc = owner.get(o); return oc !== c && !(oc && oc.on) && near(c.boxes, boxOf(o)); });
        if (hit) { c.on = false; c.why = 'next to ' + hit.id; changed = true; }
      }
    }
    // neighbouring terraces whose banks would meet share one level (one flat core each, no bank under a wall)
    const root = c => { while (c.g !== c) c = c.g; return c; };
    for (const c of C) c.g = c;
    for (let i = 0; i < C.length; i++) for (let j = i + 1; j < C.length; j++) {
      if (!C[i].on || !C[j].on) continue;
      if (C[j].boxes.some(b => near(C[i].boxes, b))) { const a = root(C[i]), b = root(C[j]); if (a !== b) b.g = a; }
    }
    for (const c of C) if (c.on && c.hb.id === 'wheeler_house') { const g = root(c); g.hp = c.hp; }
    let lo = 9, hi = 0;
    for (const c of C) {
      if (!c.on) { R8_INFO.padSkipped = (R8_INFO.padSkipped || 0) + 1; continue; }
      const hp = root(c).hp;
      c.lot.terrace = hp;
      lo = Math.min(lo, hp); hi = Math.max(hi, hp);
      for (const [x0, z0, x1, z1] of c.boxes.concat([c.yard])) {
        const [i0, i1] = span(x0 - PM - PF + HW, x1 + PM + PF + HW, NX), [j0, j1] = span(z0 - PM - PF + HD, z1 + PM + PF + HD, NZ);
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
          const x = i * CELL - HW, z = j * CELL - HD;
          const dd = Math.hypot(Math.max(x0 - x, x - x1, 0), Math.max(z0 - z, z - z1, 0));
          const v = hp * (1 - rSmooth((dd - PM) / PF)), k = j * NX + i;
          if (v > padH[k]) padH[k] = v;
        }
      }
      R8_INFO.pads++;
    }
    R8_INFO.padRange = [+lo.toFixed(2), +hi.toFixed(2)];
    R8_INFO.padGroups = new Set(C.filter(c => c.on).map(root)).size;
    for (let k = 0; k < padH.length; k++) padH[k] *= padKeep[k];
  }

  const gridAt = (G, x, z) => {
    const u = (x + HW) / CELL, v = (z + HD) / CELL;
    const i = Math.max(0, Math.min(NX - 2, Math.floor(u))), j = Math.max(0, Math.min(NZ - 2, Math.floor(v)));
    const fu = Math.min(1, Math.max(0, u - i)), fv = Math.min(1, Math.max(0, v - j)), k = j * NX + i;
    return (G[k] * (1 - fu) + G[k + 1] * fu) * (1 - fv) + (G[k + NX] * (1 - fu) + G[k + NX + 1] * fu) * fv;
  };
  const keepAt = (x, z) => gridAt(keep, x, z);
  const padAt = (x, z) => gridAt(padH, x, z);
  // distance to the nearest road edge: bilinear over the per-tile field buildForestGrid made
  const roadAt = (x, z) => {
    const u = (x + HW) / TILE - 0.5, v = (z + HD) / TILE - 0.5;
    const i = Math.max(0, Math.min(COLS - 2, Math.floor(u))), j = Math.max(0, Math.min(ROWS - 2, Math.floor(v)));
    const fu = Math.min(1, Math.max(0, u - i)), fv = Math.min(1, Math.max(0, v - j)), k = j * COLS + i;
    const d = (tileRoadD[k] * (1 - fu) + tileRoadD[k + 1] * fu) * (1 - fv) + (tileRoadD[k + COLS] * (1 - fu) + tileRoadD[k + COLS + 1] * fu) * fv;
    const near = tileRoad[k + (fu > 0.5 ? 1 : 0) + (fv > 0.5 ? COLS : 0)];
    return { d, road: near };
  };

  // ---- R8 signed distance to the treeline (m, + inside the woods), chamfer over the 4 m forest tiles
  let treeD = new Float32Array(COLS * ROWS);
  {
    const BIG = 1e4, dIn = new Float32Array(COLS * ROWS), dOut = new Float32Array(COLS * ROWS);
    for (let k = 0; k < forestGrid.length; k++) { dIn[k] = forestGrid[k] ? BIG : 0; dOut[k] = forestGrid[k] ? 0 : BIG; }
    const pass = A => {
      const D1 = TILE, D2 = TILE * Math.SQRT2;
      for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) {
        const k = j * COLS + i; let v = A[k];
        if (i > 0) v = Math.min(v, A[k - 1] + D1);
        if (j > 0) { v = Math.min(v, A[k - COLS] + D1); if (i > 0) v = Math.min(v, A[k - COLS - 1] + D2); if (i < COLS - 1) v = Math.min(v, A[k - COLS + 1] + D2); }
        A[k] = v;
      }
      for (let j = ROWS - 1; j >= 0; j--) for (let i = COLS - 1; i >= 0; i--) {
        const k = j * COLS + i; let v = A[k];
        if (i < COLS - 1) v = Math.min(v, A[k + 1] + D1);
        if (j < ROWS - 1) { v = Math.min(v, A[k + COLS] + D1); if (i < COLS - 1) v = Math.min(v, A[k + COLS + 1] + D2); if (i > 0) v = Math.min(v, A[k + COLS - 1] + D2); }
        A[k] = v;
      }
    };
    pass(dIn); pass(dOut);
    // tile centres: half a tile from the boundary
    for (let k = 0; k < treeD.length; k++) treeD[k] = forestGrid[k] ? dIn[k] - TILE / 2 : -(dOut[k] - TILE / 2);
  }
  const treeAt = (x, z) => {
    const u = (x + HW) / TILE - 0.5, v = (z + HD) / TILE - 0.5;
    const i = Math.max(0, Math.min(COLS - 2, Math.floor(u))), j = Math.max(0, Math.min(ROWS - 2, Math.floor(v)));
    const fu = Math.min(1, Math.max(0, u - i)), fv = Math.min(1, Math.max(0, v - j)), k = j * COLS + i;
    return (treeD[k] * (1 - fu) + treeD[k + 1] * fu) * (1 - fv) + (treeD[k + COLS] * (1 - fu) + treeD[k + COLS + 1] * fu) * fv;
  };
  // treeline rise (+) or sink (-): a slow signed noise, mostly near +-1
  const bankSign = (x, z) => Math.max(-1, Math.min(1, 1.35 * (Math.sin(x * 0.043 + 0.9 * Math.sin(z * 0.031)) * Math.cos(z * 0.039 - 0.5) + 0.3 * Math.sin(x * 0.11 + z * 0.083 + 1.7))));

  // ---- R8 knolls / hollows: compact bumps a * (1 - (r/R)^2)^2, only where the whole disc is open lawn
  const MB = 32, MBX = Math.ceil(W / MB), MBZ = Math.ceil(D / MB);
  const moundBins = new Map();
  const clearDisc = (cx, cz, R) => {
    for (const [f, n] of [[0, 1], [0.5, 8], [1, 14]]) for (let s = 0; s < n; s++) {
      const a = s / n * Math.PI * 2, x = cx + Math.cos(a) * R * f, z = cz + Math.sin(a) * R * f;
      if (Math.abs(x) > HW - 40 || Math.abs(z) > HD - 40) return 'edge';
      if (keepAt(x, z) < 0.97) return 'keep';
      if (gridAt(padH, x, z) > 0.01) return 'pad';
      if (roadAt(x, z).d < 3.5) return 'road';
      if (isForestAt(x, z) || treeAt(x, z) > -6) return 'woods';
    }
    return null;
  };
  const addMound = (m, hand) => {
    let why = clearDisc(m.x, m.z, m.r);
    // a hand feature that does not fit is shrunk (keeping its grade) before it is dropped
    if (why && hand) for (let k = 0; k < 4 && why; k++) { m.r *= 0.85; m.a *= 0.85; why = clearDisc(m.x, m.z, m.r); }
    if (why) { if (hand) R8_INFO.rejected.push({ id: m.id, why }); return false; }
    const lim = RELIEF.mound.slope * m.r;
    if (Math.abs(m.a) > lim) m.a = Math.sign(m.a) * lim;
    const i0 = Math.max(0, Math.floor((m.x - m.r + HW) / MB)), i1 = Math.min(MBX - 1, Math.floor((m.x + m.r + HW) / MB));
    const j0 = Math.max(0, Math.floor((m.z - m.r + HD) / MB)), j1 = Math.min(MBZ - 1, Math.floor((m.z + m.r + HD) / MB));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = j * MBX + i; if (!moundBins.has(k)) moundBins.set(k, []); moundBins.get(k).push(m);
    }
    R8_INFO.mounds.push(m);
    if (hand) R8_INFO.features.push({ id: m.id, x: m.x, z: m.z, a: +m.a.toFixed(2), r: +m.r.toFixed(1) });
    return true;
  };
  for (const f of RELIEF_FEATURES) addMound({ ...f }, true);
  {
    const MC = RELIEF.mound.cell;
    for (let z = -HD + MC / 2; z < HD; z += MC) for (let x = -HW + MC / 2; x < HW; x += MC) {
      if (hash(x, z, 401) > RELIEF.mound.p) continue;
      const cx = x + (hash(x, z, 402) - 0.5) * MC * 0.6, cz = z + (hash(x, z, 403) - 0.5) * MC * 0.6;
      if (R8_INFO.mounds.some(m => Math.hypot(m.x - cx, m.z - cz) < m.r + 12)) continue;
      const hollow = hash(x, z, 404) < 0.3;
      const [a0, a1] = hollow ? RELIEF.mound.hollow : RELIEF.mound.amp;
      const a = (a0 + (a1 - a0) * hash(x, z, 405)) * (hollow ? -1 : 1);
      const r = Math.max(9, Math.abs(a) / RELIEF.mound.slope) * (1 + 0.25 * hash(x, z, 406));
      // try the jittered spot, then shrink once
      if (!addMound({ id: null, x: cx, z: cz, a, r }, false)) addMound({ id: null, x: cx, z: cz, a: a * 0.7, r: r * 0.7 }, false);
    }
  }
  const moundAt = (x, z) => {
    const i = Math.floor((x + HW) / MB), j = Math.floor((z + HD) / MB);
    if (i < 0 || j < 0 || i >= MBX || j >= MBZ) return 0;
    const L = moundBins.get(j * MBX + i);
    if (!L) return 0;
    let h = 0;
    for (const m of L) {
      const s2 = ((x - m.x) ** 2 + (z - m.z) ** 2) / (m.r * m.r);
      if (s2 < 1) h += m.a * (1 - s2) * (1 - s2);
    }
    return h;
  };
  // ---- R8 dressing: a few rocks on knoll crests, shrubs on flanks / hollow rims, rocks on raised treeline banks
  {
    const dress = R8_INFO.dress;
    for (const m of R8_INFO.mounds) {
      const seed = Math.round(m.x * 13 + m.z * 7);
      const nR = m.a > 0 ? 1 + Math.floor(hash(seed, 1, 501) * 3) : 0;
      const nS = 1 + Math.floor(hash(seed, 2, 502) * (m.a > 0 ? 3 : 2));
      for (let k = 0; k < nR; k++) {
        const ang = hash(seed, k, 503) * Math.PI * 2, rr = m.r * (0.12 + 0.3 * hash(seed, k, 504));
        dress.push({ k: 'rock', x: m.x + Math.cos(ang) * rr, z: m.z + Math.sin(ang) * rr, s: 0.35 + 0.55 * hash(seed, k, 505), rot: ang * 3 });
      }
      for (let k = 0; k < nS; k++) {
        const ang = hash(seed, k, 506) * Math.PI * 2, rr = m.r * (m.a > 0 ? 0.45 + 0.3 * hash(seed, k, 507) : 0.8 + 0.12 * hash(seed, k, 507));
        dress.push({ k: 'shrub', x: m.x + Math.cos(ang) * rr, z: m.z + Math.sin(ang) * rr, s: 0.6 + 0.6 * hash(seed, k, 508), rot: ang });
      }
    }
    // treeline banks: walk the open-side tiles one tile off the woods, rocks where the bank rises
    for (let j = 2; j < ROWS - 2; j += 3) for (let i = 2; i < COLS - 2; i += 3) {
      const k = j * COLS + i;
      if (forestGrid[k] || treeD[k] < -6 || hash(i, j, 509) > 0.05) continue;
      const x = (i + 0.5) * TILE - HW, z = (j + 0.5) * TILE - HD;
      if (bankSign(x, z) < 0.4 || keepAt(x, z) < 0.97 || roadAt(x, z).d < 6) continue;
      dress.push({ k: 'rock', x, z, s: 0.4 + 0.6 * hash(i, j, 510), rot: hash(i, j, 511) * 6.28 });
    }
  }

  function townHeight(x, z, forest = 0) {
    if (!keep) return 0;
    const border = rSmooth((Math.min(x + HW, HW - x, z + HD, HD - z) - 8) / 24);
    if (border <= 0) return 0;
    const pad = padAt(x, z);
    const w = keepAt(x, z);
    if (w <= 0) return border * pad;
    const { d, road } = roadAt(x, z);
    const depth = road ? RELIEF.ditch[road.kind] || 0 : 0;
    const ditch = depth ? -depth * rSmooth((d - RELIEF.ditchIn) / (RELIEF.ditchMid - RELIEF.ditchIn))
      * (1 - rSmooth((d - RELIEF.ditchMid) / (RELIEF.ditchOut - RELIEF.ditchMid))) : 0;
    const roadW = rSmooth((d - RELIEF.roadFade[0]) / (RELIEF.roadFade[1] - RELIEF.roadFade[0]));
    const far = rSmooth((d - 18) / 30);
    const a = Math.sin(x * 0.105 + 0.8 * Math.sin(z * 0.043 + 1.1)) * Math.cos(z * 0.088 - 0.6 * Math.sin(x * 0.037));
    const b = Math.sin(x * 0.172 - z * 0.131 + 2.3);
    const c = Math.sin(z * 0.231 + 1.4 * Math.sin(x * 0.09)) * Math.sin(x * 0.207 + 0.7);
    const wave = (0.42 * a + 0.20 * b + 0.12 * c) * (0.85 + 0.25 * Math.sin(x * 0.019 + z * 0.014 + 0.7)) + 0.10;
    const swell = RELIEF.swellAmp * Math.sin(x * 0.029 + 0.4) * Math.cos(z * 0.024 - 0.3) * far;
    const lawn = (wave * RELIEF.lawnAmp + swell) * roadW * (1 - forest);
    // R8 treeline bank: bell on the signed distance to the treeline, both sides of it
    const td = treeAt(x, z) - RELIEF.bankAt, tb = td / RELIEF.bankBand;
    const bank = tb > -1 && tb < 1 ? RELIEF.bank * bankSign(x, z) * (1 - tb * tb) * (1 - tb * tb) * rSmooth((d - 3) / 6) : 0;
    const mound = moundAt(x, z);
    const T = RELIEF.tilt;   // R10 block tilt: 0 at the road edge, full past road[1] m (cut / fill bank)
    const tk = road && T.kind[road.kind] != null ? T.kind[road.kind] : 1;   // downtown Main / highways: gentler
    const tilt = T && T.amp ? tk * tiltAt(x, z) * rSmooth((d - T.road[0]) / (T.road[1] - T.road[0])) * (1 - forest) : 0;
    return border * (pad + w * (lawn + tilt + bank + ditch + mound));
  }
  townHeight.release = () => { keep = null; padH = null; padKeep = null; treeD = null; moundBins.clear(); };   // masks are only needed while the terrain is built
  return townHeight;
}

// ===========================================================================
//  WORLD DATA in the format the renderer modules consume
//  (metres from the north-west corner for buildings / road tiles,
//   tile indices for forest tiles - the same layout world3d.json used)
// ===========================================================================
export function generateWorldData() {
  if (!forestGrid) buildForestGrid();
  const roads = [], forest = [];
  const paved = new Set();
  const pave = (i, j, c) => { const k = j * COLS + i; if (!paved.has(k)) { paved.add(k); roads.push({ x: i * TILE, y: j * TILE, c }); } };
  for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) {
    const d = tileRoadD[j * COLS + i], road = tileRoad[j * COLS + i];
    if (d < -0.2 || (d < 0.9 && road && road.kind !== 'dirt')) pave(i, j, road.kind);
    else if (forestGrid[j * COLS + i]) forest.push({ x: i, y: j });
  }
  for (const a of AREAS) {
    if (!['lot', 'gravel', 'sidewalk', 'deck'].includes(a.k) || !a.r) continue;
    for (let j = Math.floor((a.r[1] + HD) / TILE); j * TILE < a.r[3] + HD; j++)
      for (let i = Math.floor((a.r[0] + HW) / TILE); i * TILE < a.r[2] + HW; i++) pave(i, j, a.k);
  }
  // landmark buildings are built by hawkins-world.js (placeholder or GLB)
  const buildings = BUILDINGS.filter(b => !b.landmark && !b.tripo && b.kind !== 'silo').map((b, i) => ({
    x: b.x - b.w / 2 + HW, y: b.z - b.d / 2 + HD, w: b.w, d: b.d, h: b.h,
    floors: b.floors, style: ['house', 'garage', 'shed', 'barn', 'trailer'].includes(b.kind) ? 'house' : 'shop',
    roof: b.roof, wall: b.wall, tiles: i + 3, id: b.id,
  }));
  const objects = SHRUBS.map(s => ({ type: 'Unit', props: { Proto: 'Bush' }, mx: s.x + HW, my: s.z + HD }));
  const wh = BUILDINGS.find(b => b.id === 'wheeler_house');
  const start = { mx: wh.x - 5 + HW, my: wh.z + 12 + HD };
  return {
    tileM: TILE, cols: COLS, rows: ROWS, worldW: W, worldD: D,
    terrainStep: 4,
    maxSlopeDeg: 23.5,   // R12: forest-terrain.js slope cap on the render triangles (cherry was 38.3 deg); town <= 25 deg with margin
    treeFar: 82, treeDensity: 0.72, treeLod1: 32,
    buildings, roads, forest, ground: [], water: [], veg: [], portals: [],
    objects, starts: [start], screens: [],
    yardTrees: YARD_TREES,
    heightOffset,
    roadCount: roads.length,
  };
}

// ===========================================================================
//  PLACES and mission waypoints
// ===========================================================================
const B = id => BUILDINGS.find(b => b.id === id);
const front = (id, out = 3) => { const p = doorOf(B(id), out); return [p.x, p.z]; };
export const PLACES = {
  wheeler: front('wheeler_house', 4),
  byers: front('byers_house', 6),
  byers_porch: front('byers_house', 2.6),
  police: front('police_station', 3),
  lab_gate: [-362, 262],
  lab_front: front('hawkins_lab', 6),
  mirkwood: [-307, -227],
  school: front('middle_school', 4),
  gym: front('school_gym', 4),
  quarry: [412, -281],
  funeral: front('funeral_home', 4),
  pond: [194, -224],
  holland: front('holland_house', 4),
  pumpkin: [-80, 362],
  cellar: [-26, 350],
  bennys: front('bennys', 5),
  harrington_pool: [-133, -91],
  melvalds: front('melvalds', 3),
  library: front('library', 4),
  junction: [506, -42],
  woods_edge: [-266, -96],
  trail: [-338, -202],
  deep_woods: [-388, -128],
  lab_ne: [-364, 198],
  lab_sw: [-548, 358],
  lab_drain: [-458, 381],
  lab_side_gate: [-460, 358],
  trailer: front('hopper_trailer', 4),
  castle_byers: [-485, -377],
};
const MISSION_AT = {
  m00: ['lab_gate'], m01: ['mirkwood'], m02: ['byers'], m03: ['police'], m04: ['trail'], m05: ['deep_woods'],
  m06: ['byers', 2, 0], m07: ['byers_porch'], m08: ['police', 0, 3], m09: ['junction'], m10: ['woods_edge'],
  m11: ['wheeler'], m12: ['wheeler', 3, 0], m13: ['lab_ne'], m14: ['lab_sw'], m15: ['school'], m16: ['harrington_pool'],
  m17: ['gym'], m18: ['quarry'], m19: ['funeral'], m20: ['lab_drain'], m21: ['lab_front', 0, -8], m22: ['lab_gate', -20, -18],
  m23: ['lab_front'], m24: ['lab_front', 0, 12], m25: ['lab_front', 0, -16], m26: ['wheeler', -2, 0], m27: ['pond'],
  m28: ['police', 0, -3], m29: ['pumpkin'], m30: ['cellar'], m31: ['police', 0, 5], m32: ['cellar', 3, 0], m33: ['holland'],
  m34: ['lab_gate', -4, 8], m35: ['lab_side_gate'], m36: ['gym', -6, 0], m37: ['gym', 18, 4], m38: ['gym', -16, 2], m39: ['gym', 6, 0],
  m40: ['wheeler', 2, 0], m41: ['mirkwood', 6, -12], m42: ['wheeler', 4, 0],
};
const HOME_AT = { mike: ['wheeler', 2, 2], nancy: ['wheeler', -3, 3], hopper: ['police', 2, 6], eleven: ['lab_ne', 30, 70], will: ['byers'], joyce: ['byers'] };

export function remapMissions(missions, heroes) {
  let n = 0;
  for (const m of missions) {
    const a = MISSION_AT[m.id];
    if (!a || !m.marker) continue;
    const p = PLACES[a[0]];
    m.marker.x = Math.round(p[0] + (a[1] || 0));
    m.marker.z = Math.round(p[1] + (a[2] || 0));
    n++;
  }
  if (heroes) for (const [k, h] of Object.entries(heroes)) {
    const a = HOME_AT[k];
    if (!a || !h.home) continue;
    const p = PLACES[a[0]];
    h.home.x = p[0] + (a[1] || 0);
    h.home.z = p[1] + (a[2] || 0);
  }
  return n;
}

// labels shown on the full map: [text, x, z, major]
export const MAP_LABELS = [
  ['霍金斯镇中心', 170, -8, 1], ['惠勒家', PLACES.wheeler[0], PLACES.wheeler[1] - 22, 1], ['拜尔斯家', -452, -352, 1], ['霍金斯国家实验室', -470, 232, 1],
  ['霍金斯警局', 100, 92, 1], ['霍金斯中学', 300, 270, 1], ['米尔克伍德', -300, -258, 1], ['洛克诺拉', -120, -200, 0],
  ['本尼汉堡', -270, 426, 1], ['萨特勒采石场', 420, -388, 1], ['霍普的拖车', 172, -222, 0], ['梅里尔农场', 0, 384, 0],
  ['枫树街', -60, 166, 0], ['樱桃街', -170, 66, 0], ['主街', 330, -36, 0], ['科恩沃利斯路', -170, -240, 0], ['克利路', -270, -130, 0],
  ['伦道夫路', -312, 160, 0], ['州道 7 号', 534, 120, 0], ['拜尔斯城堡', -490, -398, 0], ['麦尔瓦尔德商店', 154, -70, 0],
];

// ===========================================================================
//  2D MAP ART - drawn from the same tables (minimap, Z map, ground texture)
// ===========================================================================
const SURF_COL = { asphalt: '#5d6166', concrete: '#a7a59c', gravel: '#9a8f78', dirt: '#8a7556', trail: '#6e5e44' };
export function drawMapArt(ctx, s, { ground = false } = {}) {
  const P = (x, z) => [(x + HW) * s, (z + HD) * s];
  if (!forestGrid) buildForestGrid();
  ctx.fillStyle = ground ? '#3f4a2e' : '#2c4429';
  ctx.fillRect(0, 0, W * s, D * s);
  ctx.fillStyle = ground ? '#5a6a3c' : '#8a9a62';   // R12 ground: deeper green lawn base (was #636a42)
  for (let j = 0; j < ROWS; j++) {
    let i0 = -1;
    for (let i = 0; i <= COLS; i++) {
      const f = i === COLS || forestGrid[j * COLS + i];
      if (!f && i0 < 0) i0 = i;
      if (f && i0 >= 0) { ctx.fillRect(i0 * TILE * s, j * TILE * s, (i - i0) * TILE * s + 0.5, TILE * s + 0.5); i0 = -1; }
    }
  }
  if (ground) groundNoise(ctx, s);
  const areaCol = ground
    ? { square: '#62773e', sidewalk: '#b1aca0', lot: '#4d5054', gravel: '#8f8670', field: '#7a6a4a', pumpkin: '#4b3a28', water: '#253a3e', rock: '#77736a', track: '#5f7a3e', deck: '#9b8f7a' }
    : { square: '#86a05e', sidewalk: '#c9c4b8', lot: '#6c7076', gravel: '#a89c82', field: '#a89466', pumpkin: '#b0702e', water: '#3f6f8a', rock: '#9c978c', track: '#6f9a4a', deck: '#a89c88' };
  if (ground) {
    for (const l of LOTS) {
      ctx.fillStyle = l.empty ? 'rgba(112,106,66,.30)' : 'rgba(80,100,52,.36)';
      const [x0, z0] = P(l.x - l.w / 2 + 0.6, l.z0);
      ctx.fillRect(x0, z0, (l.w - 1.2) * s, (l.z1 - l.z0) * s);
    }
  }
  if (ground) groundShade(ctx, s, P);   // R11: contact darkening, painted under everything opaque below
  for (const a of AREAS) {
    ctx.fillStyle = areaCol[a.k] || '#888';
    if (a.r) { const [x0, z0] = P(a.r[0], a.r[1]); ctx.fillRect(x0, z0, (a.r[2] - a.r[0]) * s, (a.r[3] - a.r[1]) * s); }
    else if (a.e) { const [x, z] = P(a.e[0], a.e[1]); ctx.beginPath(); ctx.ellipse(x, z, a.e[2] * s, a.e[3] * s, 0, 0, Math.PI * 2); ctx.fill(); }
    if (ground && a.k === 'field') furrows(ctx, a, s, P, 'rgba(60,45,28,.35)', 2.2);
    if (ground && a.k === 'pumpkin') furrows(ctx, a, s, P, 'rgba(30,22,14,.45)', 1.6);
    if (a.k === 'track') { ctx.strokeStyle = 'rgba(235,235,225,.8)'; ctx.lineWidth = Math.max(1, 0.25 * s); const [x0, z0] = P(a.r[0] + 5, a.r[1] + 4); ctx.strokeRect(x0, z0, (a.r[2] - a.r[0] - 10) * s, (a.r[3] - a.r[1] - 8) * s); const [mx] = P((a.r[0] + a.r[2]) / 2, 0); ctx.beginPath(); ctx.moveTo(mx, z0); ctx.lineTo(mx, z0 + (a.r[3] - a.r[1] - 8) * s); ctx.stroke(); }
  }
  {
    const [qx, qz] = P(QUARRY.x, QUARRY.z);
    ctx.fillStyle = ground ? '#65625a' : '#7d786e'; ctx.beginPath(); ctx.ellipse(qx, qz, QUARRY.rx * 0.84 * s, QUARRY.rz * 0.84 * s, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = ground ? '#4a4842' : '#3f6f8a'; ctx.beginPath(); ctx.ellipse(qx, qz, QUARRY.rx * 0.6 * s, QUARRY.rz * 0.6 * s, 0, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = ground ? '#9d9a90' : SURF_COL.concrete;
  for (const dv of DRIVES) { const [x0, z0] = P(dv.x - dv.w / 2, Math.min(dv.z0, dv.z1)); ctx.fillRect(x0, z0, dv.w * s, Math.abs(dv.z1 - dv.z0) * s); }
  for (const wk of WALKS) { const [x0, z0] = P(wk.x0 - 0.6, Math.min(wk.z0, wk.z1)); ctx.fillRect(x0, z0, 1.2 * s, Math.abs(wk.z1 - wk.z0) * s); }
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const order = ['trail', 'dirt', 'gravel', 'drive', 'street', 'county', 'highway', 'main'];
  for (const k of order) for (const r of ROADS) {
    if (r.kind !== k) continue;
    const kind = ROAD_KINDS[k];
    if (k === 'trail' && ground) {
      ctx.strokeStyle = 'rgba(70,56,38,.55)'; ctx.lineWidth = 1.4 * s;
    } else {
      ctx.strokeStyle = ground ? ({ asphalt: '#3a3c40', dirt: '#6e5a40', gravel: '#857a64', concrete: '#9d9a90' }[kind.surf]) : SURF_COL[kind.surf];
      ctx.lineWidth = (roadWidth(r) + (ground ? 0.6 : 0)) * s;
    }
    if (!ground && k === 'trail') { ctx.setLineDash([3 * s, 3 * s]); ctx.lineWidth = Math.max(1.5, 1.6 * s); }
    ctx.beginPath();
    r.pts.forEach(([x, z], i) => { const [px, pz] = P(x, z); i ? ctx.lineTo(px, pz) : ctx.moveTo(px, pz); });
    ctx.stroke();
    ctx.setLineDash([]);
    if (r.bulb) { ctx.fillStyle = ctx.strokeStyle; const [bx, bz] = P(r.bulb[0], r.bulb[1]); ctx.beginPath(); ctx.arc(bx, bz, r.bulb[2] * s, 0, Math.PI * 2); ctx.fill(); }
  }
  for (const b of BUILDINGS) {
    const [x0, z0] = P(b.x - b.w / 2, b.z - b.d / 2);
    if (ground) { ctx.fillStyle = '#77736a'; ctx.fillRect(x0 - 0.6 * s, z0 - 0.6 * s, (b.w + 1.2) * s, (b.d + 1.2) * s); continue; }
    ctx.fillStyle = b.landmark && !b.landmark.endsWith('__part') ? '#c9563c' : mixHex(b.roof, '#b8aa90', 0.35);
    ctx.fillRect(x0, z0, b.w * s, b.d * s);
    ctx.strokeStyle = 'rgba(20,16,12,.75)'; ctx.lineWidth = Math.max(1, 0.4 * s);
    ctx.strokeRect(x0, z0, b.w * s, b.d * s);
  }
  if (!ground) {
    ctx.strokeStyle = '#d8d4c4'; ctx.lineWidth = Math.max(1, 0.5 * s); ctx.setLineDash([2 * s, 1.5 * s]);
    for (const f of FENCES) { ctx.beginPath(); f.pts.forEach(([x, z], i) => { const [px, pz] = P(x, z); i ? ctx.lineTo(px, pz) : ctx.moveTo(px, pz); }); ctx.stroke(); }
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(40,66,36,.85)';
    for (const t of YARD_TREES) { const [x, z] = P(t.x, t.z); ctx.beginPath(); ctx.arc(x, z, 3.2 * s, 0, Math.PI * 2); ctx.fill(); }
  }
}
function mixHex(a, b, t) {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const ch = sh => Math.round(((pa >> sh) & 255) * (1 - t) + ((pb >> sh) & 255) * t);
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
}
function furrows(ctx, a, s, P, col, gap) {
  if (!a.r) return;
  ctx.strokeStyle = col; ctx.lineWidth = Math.max(1, 0.5 * s);
  ctx.beginPath();
  for (let x = a.r[0]; x < a.r[2]; x += gap) { const [px, z0] = P(x, a.r[1]); const [, z1] = P(x, a.r[3]); ctx.moveTo(px, z0); ctx.lineTo(px, z1); }
  ctx.stroke();
}
function groundNoise(ctx, s) {
  // mottled dry November grass: soft blotches in two tones
  const r = rngOf(1983);
  for (let i = 0; i < 9000; i++) {
    const x = r() * W * s, z = r() * D * s, rad = (1.5 + r() * 6) * s;
    ctx.fillStyle = r() < 0.5 ? 'rgba(128,112,62,.10)' : 'rgba(58,80,40,.10)';
    ctx.beginPath(); ctx.arc(x, z, rad, 0, Math.PI * 2); ctx.fill();
  }
  // R11: macro patches (12-34 m): damp cool vs dry warm, so a lawn is not one even tone from the street
  const r2 = rngOf(1984);
  for (let i = 0; i < 1600; i++) {
    const x = r2() * W * s, z = r2() * D * s, rad = (12 + r2() * 22) * s;
    ctx.fillStyle = r2() < 0.5 ? 'rgba(44,72,32,.06)' : 'rgba(138,122,72,.05)';
    ctx.beginPath(); ctx.arc(x, z, rad, 0, Math.PI * 2); ctx.fill();
  }
  // R11: dry-stalk / dark-clump specks at texel scale (0.5-1.5 m), read as grain at mid distance
  for (let i = 0; i < 30000; i++) {
    const x = r2() * W * s, z = r2() * D * s, w = (0.5 + r2()) * s;
    ctx.fillStyle = r2() < 0.55 ? 'rgba(150,134,84,.14)' : 'rgba(34,52,22,.16)';
    ctx.fillRect(x, z, w, w * (0.6 + r2() * 0.8));
  }
}
// R11: contact darkening on the lawn, painted under everything opaque that follows: road verges, sidewalk / lot / drive
// rims, wall feet and pools under the yard trees. Stepped rings, not ctx.filter blur (unsupported on iOS Safari).
// Dark green, so the lawn mask in forest-environment.js (g - b) still reads these texels as grass.
const SHADE_RIM = new Set(['sidewalk', 'lot', 'deck', 'gravel', 'track']);
function groundShade(ctx, s, P) {
  const tint = a => `rgba(24,36,14,${a})`;
  const rings = [[2.4, 0.07], [1.5, 0.09], [0.8, 0.11]];
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const r of ROADS) {
    if (r.kind === 'trail') continue;
    for (const [m, a] of rings) {
      ctx.strokeStyle = tint(a); ctx.lineWidth = (roadWidth(r) + 0.6 + m * 2) * s;
      ctx.beginPath(); r.pts.forEach(([x, z], i) => { const [px, pz] = P(x, z); i ? ctx.lineTo(px, pz) : ctx.moveTo(px, pz); }); ctx.stroke();
      if (r.bulb) { ctx.fillStyle = tint(a); const [bx, bz] = P(r.bulb[0], r.bulb[1]); ctx.beginPath(); ctx.arc(bx, bz, (r.bulb[2] + m) * s, 0, Math.PI * 2); ctx.fill(); }
    }
  }
  const rect = (x0, z0, x1, z1, m, a) => {
    ctx.fillStyle = tint(a);
    const [px, pz] = P(Math.min(x0, x1) - m, Math.min(z0, z1) - m);
    ctx.fillRect(px, pz, (Math.abs(x1 - x0) + 2 * m) * s, (Math.abs(z1 - z0) + 2 * m) * s);
  };
  for (const a of AREAS) if (a.r && SHADE_RIM.has(a.k)) for (const [m, al] of rings) rect(a.r[0], a.r[1], a.r[2], a.r[3], m * 0.6, al);
  for (const dv of DRIVES) for (const [m, al] of rings) rect(dv.x - dv.w / 2, dv.z0, dv.x + dv.w / 2, dv.z1, m * 0.5, al);
  for (const wk of WALKS) for (const [m, al] of rings) rect(wk.x0 - 0.6, wk.z0, wk.x0 + 0.6, wk.z1, m * 0.4, al);
  for (const b of BUILDINGS) for (const [m, al] of [[2.6, 0.08], [1.7, 0.10], [1.1, 0.13]]) rect(b.x - b.w / 2, b.z - b.d / 2, b.x + b.w / 2, b.z + b.d / 2, m, al);
  for (const t of YARD_TREES) {
    const [x, z] = P(t.x, t.z), R = 4.2 * s, g = ctx.createRadialGradient(x, z, 0, x, z, R);
    g.addColorStop(0, tint(0.30)); g.addColorStop(0.55, tint(0.16)); g.addColorStop(1, tint(0));
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, z, R, 0, Math.PI * 2); ctx.fill();
  }
}

// R11: 1 m lawn mask for the instanced grass tufts (forest-ground-cover.js createLawnTufts): open (non-forest) tiles
// minus roads (+0.9 m), drives, walks, painted areas except the square, buildings (+1 m), water, the quarry, yard-tree
// trunks and props. ~1 MB Uint8Array, built once.
export function makeLawnMask(res = 1) {
  if (!forestGrid) buildForestGrid();
  const nx = Math.ceil(W / res), nz = Math.ceil(D / res), m = new Uint8Array(nx * nz);
  for (let j = 0; j < nz; j++) {
    const tj = Math.min(ROWS - 1, Math.floor(j * res / TILE));
    for (let i = 0; i < nx; i++) m[j * nx + i] = forestGrid[tj * COLS + Math.min(COLS - 1, Math.floor(i * res / TILE))] ? 0 : 1;
  }
  const I = x => Math.floor((x + HW) / res), J = z => Math.floor((z + HD) / res);
  const clearRect = (x0, z0, x1, z1) => {
    const i0 = Math.max(0, I(Math.min(x0, x1))), i1 = Math.min(nx - 1, I(Math.max(x0, x1)));
    const j0 = Math.max(0, J(Math.min(z0, z1))), j1 = Math.min(nz - 1, J(Math.max(z0, z1)));
    for (let j = j0; j <= j1; j++) if (i1 >= i0) m.fill(0, j * nx + i0, j * nx + i1 + 1);
  };
  const clearEllipse = (x, z, rx, rz) => {
    const j0 = Math.max(0, J(z - rz)), j1 = Math.min(nz - 1, J(z + rz));
    for (let j = j0; j <= j1; j++) {
      const wz = (j + 0.5) * res - HD - z, q = 1 - (wz * wz) / (rz * rz);
      if (q <= 0) continue;
      const hx = rx * Math.sqrt(q), i0 = Math.max(0, I(x - hx)), i1 = Math.min(nx - 1, I(x + hx));
      if (i1 >= i0) m.fill(0, j * nx + i0, j * nx + i1 + 1);
    }
  };
  for (const r of ROADS) {
    const hw = r.kind === 'trail' ? 1.0 : roadWidth(r) / 2 + 0.9, st = Math.max(res * 0.5, hw * 0.5);
    for (let k = 0; k < r.pts.length - 1; k++) {
      const [ax, az] = r.pts[k], [bx, bz] = r.pts[k + 1], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / st));
      for (let t = 0; t <= n; t++) clearEllipse(ax + (bx - ax) * t / n, az + (bz - az) * t / n, hw, hw);
    }
    if (r.bulb) clearEllipse(r.bulb[0], r.bulb[1], r.bulb[2] + 0.9, r.bulb[2] + 0.9);
  }
  for (const a of AREAS) {
    if (a.k === 'square') continue;
    if (a.r) clearRect(a.r[0] - 0.5, a.r[1] - 0.5, a.r[2] + 0.5, a.r[3] + 0.5);
    else if (a.e) clearEllipse(a.e[0], a.e[1], a.e[2] + 0.5, a.e[3] + 0.5);
  }
  for (const dv of DRIVES) clearRect(dv.x - dv.w / 2 - 0.5, dv.z0, dv.x + dv.w / 2 + 0.5, dv.z1);
  for (const wk of WALKS) clearRect(wk.x0 - 1.1, wk.z0, wk.x0 + 1.1, wk.z1);
  for (const b of BUILDINGS) clearRect(b.x - b.w / 2 - 1, b.z - b.d / 2 - 1, b.x + b.w / 2 + 1, b.z + b.d / 2 + 1);
  for (const w of WATERS) clearEllipse(w.x, w.z, w.rx + 1, w.rz + 1);
  clearEllipse(QUARRY.x, QUARRY.z, QUARRY.rx + 2, QUARRY.rz + 2);
  for (const t of YARD_TREES) clearEllipse(t.x, t.z, 0.9, 0.9);
  for (const p of PROPS) { const rr = p.t === 'car' || p.t === 'bus' ? 3.5 : 1.2; clearEllipse(p.x, p.z, rr, rr); }
  let open = 0; for (let k = 0; k < m.length; k++) open += m[k];
  return { res, nx, nz, open, at(x, z) { const i = I(x), j = J(z); return i >= 0 && j >= 0 && i < nx && j < nz ? m[j * nx + i] : 0; } };
}

export const worldToArt = (x, z, s) => [(x + HW) * s, (z + HD) * s];

export function info() {
  return { W, D, buildings: BUILDINGS.length, landmarks: BUILDINGS.filter(b => b.landmark && !b.landmark.endsWith('__part')).length, lots: LOTS.length, houses: LOTS.filter(l => l.house).length, yardTrees: YARD_TREES.length, props: PROPS.length, roads: ROADS.length, poles: POLE_LINES.reduce((a, l) => a + l.length, 0) };
}
