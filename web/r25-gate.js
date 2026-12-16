// R25 gate (combat_overhaul/outdoor_aaa/brief_r25.md). Own tiny module so r21-ref / r22-trees / r24-look / r25-look can read
// it without an import cycle. R25 builds on R24 (which builds on R23): ?r25=0 OR ?r24=0 OR ?r23=0 at boot = R25 not installed /
// injected anywhere (exact R24 programs). Live A/B: window.hkR25(0|1) sets R25U; shaders read R25K, whose value is the
// product hkR25 x hkR24 x hkR23 (a getter, read by three at upload time), so hkR24(0) / hkR23(0) still give R23 / R22 looks.
import { R23U } from './r23-look.js';
import { R24U } from './r24-gate.js';
const Q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams('');
export const R25_ON = Q.get('r25') !== '0' && Q.get('r24') !== '0' && Q.get('r23') !== '0';
export const R25U = { value: R25_ON ? 1 : 0 };   // user switch (hkR25)
export const R25K = { get value() { return R25_ON ? R25U.value * R24U.value * R23U.value : 0; }, set value(v) {} };   // effective, = uniform hkR25
export const R25_DECL = '#ifndef R25_UNI\n#define R25_UNI\nuniform float hkR25;\n#endif\n';
