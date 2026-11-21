shader_type spatial;
// Ground shader for Hawkins.
//
// The floor used to be a StandardMaterial3D: one quad, the APK's map art at
// 8 px/m, no relief. At eye level a texel is 12.5 cm and covers ~23 screen
// px, so the town floor read as a grid of flat coloured squares - the single
// biggest reason the frames do not look like a real place.
//
// This shader keeps the art (the colours ARE the map) but stops it being a
// picture:
//   * three detail bands from tools/ground_detail.py multiply the albedo at
//     ~0.35 m, ~1.6 m and ~6 m, so flat blocks get surface variation;
//   * a normal map derived from the art's own luminance
//     (tools/ground_normal.py) gives the kerbs, verges and road crown relief
//     that the sun can actually catch;
//   * roughness varies with the detail, so the tarmac and the grass do not
//     return the same highlight.
//
// Everything here is scale-based rather than screen-space: the detail is in
// metres, so it does not swim when the camera moves.
//
// ---------------------------------------------------------------------------
// MICRO SURFACE (added after the frames were measured at street height)
//
// The three detail bands above are 0.35-6 m, which fixes the BLOCK-level look
// but leaves the 1-20 cm scale empty. At 1.25 m off the floor that gap is what
// the eye lands on first: asphalt with no aggregate, pavement with no slab
// joints, grass with no blades. All three read as painted card, because at that
// distance the art's flat colour blocks are magnified 20x and the normal map
// derived from the art has nothing smaller than a 12.5 cm texel to offer.
//
// tools/ground_micro.py generates the missing octaves into one RGBA height
// field - R asphalt aggregate and tar streaks, G concrete slab joints, B grass
// clumps, A gravel and dirt ruts - and this stage blends the four by what the
// art says the surface IS, multiplies the blend into the albedo, and bumps the
// normal from it. It is a HEIGHT field, not a colour: the map's own colours and
// its painted markings survive untouched, only the tooth is new.
//
// The four channels tile at different metres, so the joints stay 1.5 m apart
// while the aggregate stays fine; the finite-difference bump is taken at a
// single world-space epsilon so the bump does not depend on which channel won.

uniform sampler2D albedo_tex : source_color, filter_linear_mipmap_anisotropic;

// The ZONE MAP: the same town, with every object glyph stripped out and every
// texel replaced by the ground class it belongs to (tools/zone_map.py).
//
// This exists because the atlas is a MAP, not a floor texture. It draws cars,
// hedges, fences and benches as 1-2 texel glyphs, and at 12.5 cm per texel a
// camera 1.25 m off the ground magnifies each of those into a 20 px block. No
// blur fixes that: at 2 m blur each glyph becomes a 2 m dark smear, which is
// exactly what the street frames showed before this map existed.
//
// The zone map is flat by construction - asphalt, pavement, grass, dirt, water,
// road paint - so it can be trusted at any distance, and its edges are the real
// zones (kerbs, road edges, shorelines) rather than scattered pixels.
uniform sampler2D zone_tex : source_color, filter_linear_mipmap_anisotropic;
uniform bool use_zone = false;
uniform sampler2D normal_tex : hint_normal, filter_linear_mipmap_anisotropic;
uniform sampler2D detail_tex : filter_linear_mipmap, repeat_enable;
uniform sampler2D micro_tex : filter_linear_mipmap_anisotropic, repeat_enable;

// Repeat counts over the 672 x 384 m quad. Chosen so one tile is a round number
// of metres: 1920 x 1097 ~ 0.35 m of world per detail texel.
uniform vec2 detail_scale = vec2(1920.0, 1097.0);
uniform float detail_strength = 0.55;
uniform float normal_strength = 0.85;
uniform float roughness_base = 0.95;
// The ground is a 672 x 384 m plane. A specular lobe on a plane that big is a
// mirror of the sky: every dark cloud becomes a 2-4 m dark streak lying on the
// road, and on an open tarmac those streaks are the "spilled paint" the frames
// kept showing. 0.06 was low enough to look plausible in a still and still put
// them there; 0.0 removes the lobe outright.
uniform float spec_amount = 0.06;

// Metres per full tile of each micro channel. Concrete carries 4 slabs per
// tile, so 6 m means a 1.5 m slab - the size of a real pavement slab.
uniform float micro_asphalt_m = 2.0;
uniform float micro_concrete_m = 6.0;
// Grass and dirt tile at 0.9 m, not 2.5. At 2.5 m one texel of the height
// field is 2.4 mm but the FEATURES it draws are 2-4 m across, which is a
// blotchy, muddy field from eye level - the second street frame read as a
// swamp. Real verge has no structure coarser than a clump of blades.
uniform float micro_grass_m = 0.9;
uniform float micro_dirt_m = 0.9;
// How hard the micro height rides on the colour.
//
// This is now the ONLY thing giving the ground a near-field surface, because
// the atlas colour is read through a 2 m low-pass (see art_lod). At 0.16 it
// was invisible - a lawn with no tooth at all.
//
// The 0.50 the atlas path was tuned to was re-measured on the ZONE map, straight
// down at 4 m over a road: at 0.50 the aggregate's own mottling adds a 2-4 m
// dark ripple to the tarmac that reads as stains (frame row Sd 0.0039 -> 0.0011
// at 0.0, i.e. the mottling was 3.5x the rest of the frame's variation). 0.25
// keeps a tooth you can see from a standing eye and stops the ripple.
uniform float micro_albedo = 0.25;
// Bump strength in world units: the height field is 0..1 over one world metre
// of gradient, so 0.06 tilts the normal by about 3.4 degrees at full slope.
uniform float micro_bump = 0.06;
uniform float micro_bump_depth = 0.55;
// Mip level the art is read at for COLOUR.
//
// The atlas is a hand-drawn map: its concrete and tarmac carry dithered speckle
// at 3-8 px. From above that is texture; at 1.25 m off the floor one 8 px clump
// is a 1 m white blob lying on the road, and those blobs - not the hedges - are
// the second most obvious "this is a picture" tell in every street frame.
//
// Reading the colour at a raised mip averages a 3-texel cell (~0.35 m) and
// dissolves the dither, while the painted lane stripes, kerb lines and plaza
// edges are all 0.5 m or wider and survive. The tooth that the dither used to
// fake is now supplied by micro_tex, at a scale the eye actually expects.
//
// 1.0, measured: a sweep of 0 / 1 / 1.5 / 2 / 3 from one fixed pose showed the
// dither dissolving by 1.0 while the painted lane stripes and kerb lines stay
// crisp. Above 2 the whole road softens into a smear and the road markings go
// with it. The atlas import MUST have mipmaps enabled or textureLod clamps to 0
// and this does nothing at all - that mistake cost one full render pass.
uniform float albedo_lod = 1.0;

// Grade of the zone colour (see the block that uses them). Gamma lifts the
// map's deliberately dark base tones, gain restores absolute brightness.
// MEASURED. The zone colours sit far apart in linear light: pavement sRGB 96
// is 0.114 linear, tarmac sRGB 33 is 0.016 - a 7x ratio, where real concrete
// against real asphalt is 2-3x. Rendered at 0.80/1.30 the pavement measured
// RGB 175 against road 110: a white slab beside a dark street. A 0.65 gamma
// compresses that ratio to 3.2x and 1.15 puts the pair at a believable
// contrast while keeping the lawns a lit mid-green.
uniform float ground_gamma = 0.65;
uniform float ground_gain = 1.15;

varying vec3 world_pos;

void vertex() {
	world_pos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}

// Height of the blended micro surface at a world point. Four taps, each at its
// own repeat, weighted by what the art's colour says the ground is there.
float micro_height(vec2 p, vec4 w) {
	float a = texture(micro_tex, p / micro_asphalt_m).r;
	float c = texture(micro_tex, p / micro_concrete_m).g;
	float g = texture(micro_tex, p / micro_grass_m).b;
	float d = texture(micro_tex, p / micro_dirt_m).a;
	return dot(vec4(a, c, g, d), w);
}

// How hard to blur the atlas for COLOUR, as a mip level, by view distance.
//
// A glyph on this map is 1-2 texels. Whether that is a problem depends only on
// how many screen pixels one texel covers: at 2 m from the eye it is ~255 px,
// at 20 m it is 26 px, at 60 m it is under 9 px and the glyph reads as the
// pixel art it is. So the LOD has to fall with distance, which is the opposite
// of what the hardware mip chain does - this is a deliberate override.
//
//   under 4 m   LOD 4.0  (a 2 m box: zone colour only, no glyphs)
//   4-45 m      linear to 0.0
//   past 45 m   LOD 0.0  (the art exactly as drawn)
//
// The 4 m near limit matters: at 12 m (the first value tried) the pavement in
// the spawn frame still showed the map's kerb glyphs as a chequered band, and
// the pavement is 2-4 m from this camera. 45 m is where a texel falls under
// ~12 px and the art's own pixel grid starts to read as pixels rather than as
// blobs, which is the point of using it at all.
// The ramp is FLAT on purpose - measured, not assumed.
//
// Three versions of a distance ramp were rendered from the blocks pose (the one
// with a lake 30 m ahead). At every ramp that opened the atlas back up past
// LOD 2, the lake's painted shore came back as a red/white/blue confetti band:
// the map draws the shore as a 1-texel dashed line, and at 30 m one atlas texel
// still covers 6.7 screen px - a visible block. Opening the art up only becomes
// safe at ~130 m, by which point the town's road layout is gone anyway.
//
// So the atlas is ALWAYS read as zone colour (a 2 m box). That is genuinely
// what the map is: a zone map for a game seen from 60 m up. What the eye needs
// from a ground surface at 1-100 m is supplied by the micro height field, and
// what the eye needs from a ROAD is supplied by `paint` below, which selects
// lane markings by colour rather than by sharpness.
float art_lod(float view_dist) {
	// A mild relaxation far away only: past 90 m the hardware mip chain is
	// already blurring, and letting the ramp reach LOD 2 keeps distant fields
	// from being a flat wash of one value.
	return mix(4.0, 2.0, smoothstep(90.0, 220.0, view_dist));
}


void fragment() {
	// textureLod rather than texture: the LOD is chosen on purpose (see
	// art_lod above), not by the screen-space derivative, so the dither is
	// gone at every distance and does not come back as a moire when the camera
	// stops moving.
	vec3 art_hi = textureLod(albedo_tex, UV, albedo_lod).rgb;

	// --- the atlas is a MAP, not a ground texture ---
	//
	// At 8 px/m one atlas texel is 12.5 cm. Every glyph on it - a fence post, a
	// bush, a car, a kerb - is 1 or 2 texels across. Seen from 60 m up in the
	// original 2D game that is exactly one pixel. Seen from 1.25 m off the floor
	// each one is a 20 px block, and a street frame becomes a field of white and
	// red chequers lying on the lawn. No amount of mip selection fixes it: the
	// glyph IS the signal at those LODs.
	//
	// So the art is used for what it is good at - ZONE COLOUR, reliable at any
	// blur - and not for surface. The colour comes from a hard low-pass (LOD 4
	// = a 2 m box, i.e. the art read at the scale the 2D camera saw it), and
	// the actual ground is built from the micro height field below, which is
	// real noise at real-world scales and does not care how high the camera is.
	//
	// The exception is road paint: white and yellow lane markings are 0.5-1 m
	// wide and are the one thing on the map that should survive at eye level. It
	// survives by selection, not by LOD - see `paint` below.
	float dist = distance(world_pos.xz, CAMERA_POSITION_WORLD.xz);
	vec3 art_lo = textureLod(albedo_tex, UV, art_lod(dist)).rgb;

	// --- zone map: the same town with the glyphs removed ---
	//
	// When the zone map exists it replaces the blurred atlas outright. It is the
	// atlas's zones at 0.5 m resolution with every object pixel filled in by the
	// ground around it, so it has no glyphs to blur and no smears at the blur
	// radius - the two failure modes the atlas versions kept trading against
	// each other. Road paint is baked in (0.5 m wide), so the `paint` selection
	// below is skipped when it is in use.
	// --- colour grade ---
	//
	// Blurring the atlas to zone colour also removed the bright dither that was
	// keeping the mean up, and the map's base tones are drawn DARK: grass is
	// sRGB (40,72,48), tarmac (33,41,55). At the exposure this scene is lit for
	// that renders as a muddy, near-black lawn - measured at frame p50 0.18,
	// where a sunny street should sit near 0.35. A 0.65 gamma also compresses
	// the 7x pavement/tarmac ratio the map uses into the 3x real concrete
	// against real asphalt has.
	//
	// The zone map is authored already in final colours, so it is NOT graded -
	// running this on it would blow the pavement out to white.
	art_lo = pow(max(art_lo, vec3(0.0)), vec3(ground_gamma)) * ground_gain;

	vec3 art;
	if (use_zone) {
		// Zone colours are sRGB in the file and sampled through a source_color
		// sampler, so they arrive in linear light, which is what ALBEDO wants.
		art = texture(zone_tex, UV).rgb;
	} else {
		// Legacy path: the atlas with its road paint isolated by colour. Kept so
		// the two can be compared in one build by flipping `use_zone`.
		vec3 dev = art_hi - art_lo;
		float base_sat = max(max(art_lo.r, art_lo.g), art_lo.b)
				- min(min(art_lo.r, art_lo.g), art_lo.b);
		float dev_lum = dot(dev, vec3(0.299, 0.587, 0.114));
		float paint = clamp(dev_lum * 3.0, 0.0, 1.0)
				* clamp(1.0 - base_sat * 8.0, 0.0, 1.0);
		art = art_lo + dev * paint;
	}

	// Three bands, each at its own repeat, so nothing tiles visibly.
	float fine = texture(detail_tex, UV * detail_scale).r;
	float mid = texture(detail_tex, UV * detail_scale * 0.22).g;
	float broad = texture(detail_tex, UV * detail_scale * 0.06).b;

	// Centre each band on 1.0 and combine. The ranges are deliberately small:
	// the art already carries the colour, this only adds tooth and mottling.
	//
	// These must be `1.0 + (x - 0.5) * k`, NOT `0.5 + (x - 0.5) * k`. The first
	// version used the latter and multiplied the whole town's albedo by 0.33 on
	// average: the downtown frame came out almost black.
	// 0.14 / 0.04 rather than 0.22 / 0.14: the broad band's tile is 5.8 m, and
	// once the atlas stopped contributing its own detail those 5-8 m blobs were
	// the ONLY variation left at that scale - which rendered as brown and grey
	// smears flowing across road and lawn, visually identical to spilled paint.
	// The bands now only feather the two smallest scales; the surface itself is
	// the micro layer.
	float d = (1.0 + (fine - 0.5) * 0.26)
			* (1.0 + (mid - 0.5) * 0.24)
			* (1.0 + (broad - 0.5) * 0.03);
	// Three independent bands multiply, so their extremes compound: in the
	// brightest 1% of the atlas where all three land near 1.0 the product is
	// 1.83, and those were the hard white blotches across the road. Clamping is
	// what keeps the detail as variation instead of as blowout.
	d = clamp(d, 0.78, 1.22);
	// detail_strength was declared but never applied, so every probe that "turned
	// the detail bands off" was measuring nothing. It now scales the deviation
	// from 1.0, which is the only way to isolate these bands in a render.
	d = 1.0 + (d - 1.0) * detail_strength;

	// A little desaturation: the APK art is drawn brighter than daylight at
	// eye level, and a fully saturated green verge reads as poster paint.
	float lum = dot(art, vec3(0.299, 0.587, 0.114));
	art = mix(vec3(lum), art, 0.88);

	// --- surface class, from the art's own colour ---
	//
	// The atlas uses one flat colour per material, so three soft tests are
	// enough and no lookup texture is needed. The weights sum to 1 by
	// construction, which is what keeps a boundary from double-counting.
	//
	// With the zone map on, the classes are exact rather than inferred: the map
	// states which one each texel is. The thresholds below are keyed to the zone
	// palette in linear light - grass (0.11,0.20,0.055), dirt (0.26,0.19,0.10),
	// pavement (0.30,0.29,0.28), asphalt (0.075,0.08,0.09) - and the atlas
	// version's thresholds sit at a completely different level because that art
	// is drawn a stop darker, so the two cannot share one set.
	float mx = max(art.r, max(art.g, art.b));
	float mn = min(art.r, min(art.g, art.b));
	float sat = mx - mn;
	float green = clamp((art.g - max(art.r, art.b)) * 9.0, 0.0, 1.0);
	float brown = clamp((art.r - art.b) * 3.5, 0.0, 1.0) * (1.0 - green)
			* clamp(1.0 - sat * 1.6, 0.0, 1.0);
	float pale = use_zone
			? clamp((lum - 0.16) * 6.0, 0.0, 1.0) * (1.0 - green)
			: clamp((lum - 0.42) * 3.0, 0.0, 1.0) * (1.0 - green);
	float asphalt = clamp(1.0 - green - brown - pale, 0.0, 1.0);
	vec4 w = vec4(asphalt, pale, green, brown);
	float wsum = max(w.x + w.y + w.z + w.w, 1e-4);
	w /= wsum;

	// --- micro surface ---
	vec2 wp = world_pos.xz;
	float h0 = micro_height(wp, w);

	// Finite difference at a fixed world epsilon, so the bump is in metres and
	// not in texels of whichever channel dominated this pixel. 0.12 m is one
	// art texel: smaller than the smallest visible feature, large enough to
	// stay off the noise floor of a 1024-tex texture seen from 1.25 m.
	// Named EPS_M, not E: Godot's shader language already defines E as Euler's
	// number, and redeclaring it fails the whole shader to compile.
	const float EPS_M = 0.12;
	float hx = micro_height(wp + vec2(EPS_M, 0.0), w);
	float hz = micro_height(wp + vec2(0.0, EPS_M), w);
	// Grass height is a fine, isotropic clump field, so its relief is suppressed
	// separately: at 0.9 m tiling the same 0.06 bump produced visible 2 m dark
	// swirls on the lawns.
	h0 = mix(h0, 0.5, green * 0.6);
	hx = mix(hx, 0.5, green * 0.6);
	hz = mix(hz, 0.5, green * 0.6);

	// Height rides on the albedo as a multiplication around 1.0, so the map's
	// colours are preserved and only their luminance gains tooth.
	float micro_v = 1.0 + (h0 - 0.5) * micro_albedo * 2.0;
	ALBEDO = art * d * micro_v;

	// Base relief from the art's luminance, then the micro slope on top. Both
	// are in the same tangent frame as the quad's UVs, so they add directly.
	//
	// The base normal map is DERIVED FROM THE ART, so it encodes the map's
	// glyphs as bumps: a 1-texel fence line becomes a 12.5 cm wall, and from
	// 1.25 m off the floor that is a set of hard dark smears lying across the
	// lawn. It fades out on the same distance ramp as the albedo, leaving only
	// the micro slope, which is real terrain at real scales.
	vec3 nrm = texture(normal_tex, UV).rgb;
	// With the zone map on, this normal map is not relief - it is the atlas's own
	// glyph outlines turned into grooves. Measured looking straight down at the
	// road with only this term switched off: the frame's 2-4 m "cracked mud"
	// outlines disappear entirely and the asphalt reads as asphalt (row Sd
	// 0.0072 -> 0.0040). The zone map has no glyphs to encode, so there is
	// nothing here to keep.
	float nfade = use_zone ? 0.0 : (1.0 - smoothstep(4.0, 45.0, dist));
	vec3 bump = normalize(vec3(
			-(hx - h0) / EPS_M * micro_bump,
			1.0,
			-(hz - h0) / EPS_M * micro_bump));
	// Rotate the world-space bump into the tangent frame the base map lives in:
	// the ground quad's normal is +Y, its tangent +X, its bitangent +Z, and the
	// imported normal map already encodes that. Combining the two by adding the
	// XY of the world bump to the packed normal keeps both without needing a TBN.
	vec2 base_xy = (nrm.xy * 2.0 - 1.0) * nfade;
	vec2 micro_xy = bump.xz * micro_bump_depth;
	vec2 comb = base_xy + micro_xy;
	nrm = vec3(comb * 0.5 + 0.5, nrm.z);

	NORMAL_MAP = nrm;
	NORMAL_MAP_DEPTH = normal_strength;
	// Wet-looking sheen on flat tarmac, dusty on the verge: the detail band
	// carries the difference. Micro height adds the fine variation so a low sun
	// breaks the road into patches instead of one mirror.
	ROUGHNESS = clamp(roughness_base - (fine - 0.5) * 0.12 - (h0 - 0.5) * 0.10,
			0.62, 1.0);
	// The atlas already paints pale streaks into the road; a strong specular
	// term turned those into white pools that read as snow.
	SPECULAR = spec_amount;
	METALLIC = 0.0;
}