// R28 gate (combat_overhaul/outdoor_aaa/brief_r28.md). Own tiny module (no import cycle: r28-look / game.js read it).
// R28 builds on R27: ?r28=0 (or ?r27=0 / ?r26=0 / ... / ?r23=0) at boot = R28 not installed / injected anywhere (R27 programs;
// the composite keeps its '#ifdef R28_POST' text but the define is never set = R27 output).
// Live A/B: window.hkR28(0|1) sets R28U; shaders read R28K = hkR28 x hkR27 x hkR26 x ... (getter, read by three at upload).
// R28P = per-part switches (capture attribution, 1 = on): post (composite fleck suppression + ground highlight shoulder),
//   road (asphalt albedo / lit fleck 2x2-quad low-pass), grass (bent blades + deep varied green), stone (dark / warm / small /
//   fewer flakes, facet shading), pale (low-sat flake knee on litter / clutter / R20 scatter); surf = hard-surface MASK frame
//   (asphalt red, concrete / shoulder / line / gravel / dirt blue; capture only, independent of hkR28, 0 at boot).
// R28KP[part] = R28K x R28P[part] (the uniform each part's shader binds as 'hkR28').
import { R27_ON, R27K } from './r27-gate.js';
const Q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams('');
export const R28_ON = R27_ON && Q.get('r28') !== '0';
export const R28U = { value: R28_ON ? 1 : 0 };   // user switch (hkR28)
export const R28K = { get value() { return R28_ON ? R28U.value * R27K.value : 0; }, set value(v) {} };
export const R28_PARTS = ['post', 'road', 'grass', 'stone', 'pale'];
export const R28P = { post: { value: 1 }, road: { value: 1 }, grass: { value: 1 }, stone: { value: 1 }, pale: { value: 1 }, surf: { value: 0 } };
export const R28KP = Object.fromEntries(R28_PARTS.map(p => [p, { get value() { return R28K.value * R28P[p].value; }, set value(v) {} }]));
export const R28_DECL = '#ifndef R28_UNI\n#define R28_UNI\nuniform float hkR28;\n#endif\n';
