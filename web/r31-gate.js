// R31 gate (combat_overhaul/outdoor_aaa/brief_r31.md). Own tiny module (no import cycle: r31-look / game.js / forest-atmosphere read it).
// R31 builds on R30: ?r31=0 (or ?r30=0 / ?r29=0 / ... / ?r23=0) at boot = R31 not installed / injected anywhere (R30 programs;
// the composite keeps its '#ifdef R31_POST' text but the define is never set = R30 output).
// Live A/B: window.hkR31(0|1) sets R31U; shaders read R31K = hkR31 x hkR30 x hkR29 x ... (getter, read by three at upload).
// R31P = per-part switches (capture attribution, 1 = on):
//   road  (hk:asphalt, on the R30 chain: about half of R29's albedo lift back, grain contrast x0.5, rougher / dimmer / flatter
//          grain specular = no glints), speck (composite: blue-cast horizontal ground brighter than the R29 local mean keeps 35 %
//          of the excess; R29's own compression never ran on the sky-lit asphalt), pale (composite, end of the grade: lit
//          yellow-green ground -> luma shoulder + red toward mid(g, b) + HSV sat kept / capped = out of the capture's pale window).
// R31DBG = composite debug view (not x R31K, capture only): 0 off, 1 R31 pale weight, 2 R30 lawn weight r30G, 3 R31 speck weight
//          (red = 1, blue = 0).
import { R30_ON, R30K } from './r30-gate.js';
const Q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams('');
export const R31_ON = R30_ON && Q.get('r31') !== '0';
export const R31U = { value: R31_ON ? 1 : 0 };   // user switch (hkR31)
export const R31K = { get value() { return R31_ON ? R31U.value * R30K.value : 0; }, set value(v) {} };
export const R31_PARTS = ['road', 'speck', 'pale'];
export const R31P = Object.fromEntries(R31_PARTS.map(p => [p, { value: 1 }]));
export const R31KP = Object.fromEntries(R31_PARTS.map(p => [p, { get value() { return R31K.value * R31P[p].value; }, set value(v) {} }]));
export const R31DBG = { value: 0 };
export const R31_DECL = '#ifndef R31_UNI\n#define R31_UNI\nuniform float hkR31;\n#endif\n';
