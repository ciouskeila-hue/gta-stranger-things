// R24 gate (combat_overhaul/outdoor_aaa/brief_r24.md). Own tiny module so r22-trees / r23-look / r24-look can all read it
// without an import cycle. R24 builds on R23: ?r24=0 OR ?r23=0 at boot = R24 not installed / injected anywhere (exact R23
// programs); window.hkR24(0|1) live = same-frame A/B through the uniform below (every R24 term is mix(r23, r24, hkR24)).
const Q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams('');
export const R24_ON = Q.get('r24') !== '0' && Q.get('r23') !== '0';
export const R24U = { value: R24_ON ? 1 : 0 };
export const R24_DECL = '#ifndef R24_UNI\n#define R24_UNI\nuniform float hkR24;\n#endif\n';
export const R23_DECL = '#ifndef R23_UNI\n#define R23_UNI\nuniform float hkR23;\n#endif\n';
