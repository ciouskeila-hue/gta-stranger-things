// R29 gate (combat_overhaul/outdoor_aaa/brief_r29.md). Own tiny module (no import cycle: r29-look / game.js / forest-atmosphere read it).
// R29 builds on R28: ?r29=0 (or ?r28=0 / ?r27=0 / ... / ?r23=0) at boot = R29 not installed / injected anywhere (R28 programs;
// the composite keeps its '#ifdef R29_POST' text but the define is never set = R28 output, bit for bit).
// Live A/B: window.hkR29(0|1) sets R29U; shaders read R29K = hkR29 x hkR28 x hkR27 x ... (getter, read by three at upload).
// R29P = per-part switches (capture attribution, 1 = on):
//   grade  (forest-atmosphere composite R29_POST: ground local-mean bright compression + softer R14b / R15 contrast on ground +
//           dark-ground toe lift + wider highlight shoulder), road (hk:asphalt albedo high-frequency contrast x0.5 around the median),
//   grass  (R29 tuft geometry: dense thin bent blades, swapped on lawn tufts / R21 fan / R18 weed; R27 curl + R28 radial arc off
//           = no star; per-blade deep green), pale (litter / cap / veg / stone: darker + desaturated toward the lawn),
//   ground (Hawkins ground shader lawn layers: leaf drifts / single leaves / straw-thatch / yellow strokes / kerb grit / litter
//           normal map damped), wall (siding: landmark *_siding + Tripo house atlas pale wall texels -> weathered grey-brown wood,
//           dust / water stains, rough, lit-side highlight shoulder; trim / door shoulder only; brick untouched).
// R29_GABL = ground layer ABLATION (capture pale attribution, independent of hkR29, 0 at boot): x leaf (drifts + single leaves +
//   R17 leaf spots), y dry (thatch / dead flecks / R17 straw / kerb grit), z normal (litter normal map on the lawn), w stroke
//   (yellow blade-stroke highlight). R29_MASK = siding (magenta) / other hooked facade (cyan) debug frame (capture wall ROI).
import { R28_ON, R28K } from './r28-gate.js';
const Q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams('');
export const R29_ON = R28_ON && Q.get('r29') !== '0';
export const R29U = { value: R29_ON ? 1 : 0 };   // user switch (hkR29)
export const R29K = { get value() { return R29_ON ? R29U.value * R28K.value : 0; }, set value(v) {} };
export const R29_PARTS = ['grade', 'road', 'grass', 'pale', 'ground', 'wall'];
export const R29P = Object.fromEntries(R29_PARTS.map(p => [p, { value: 1 }]));
export const R29KP = Object.fromEntries(R29_PARTS.map(p => [p, { get value() { return R29K.value * R29P[p].value; }, set value(v) {} }]));
export const R29_GABL = { value: { x: 0, y: 0, z: 0, w: 0, isVector4: true } };   // replaced by a THREE.Vector4 in r29-look
export const R29_MASK = { value: 0 };
export const R29_DECL = '#ifndef R29_UNI\n#define R29_UNI\nuniform float hkR29;\n#endif\n';
