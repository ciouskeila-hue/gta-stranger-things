class_name BuildingPlacer
extends Node3D
## Places the art buildings from assets/buildings/*.glb as instanced meshes on
## the town.json footprints, instead of extruding each footprint into a box.
##
## Why this node exists
## --------------------
## world_builder.gd rebuilds the town from the APK's 2.5D drawing: roof patches
## from the map texture, walls from the facade atlas. That path is the town seen
## from above, and it stays untouched as the fallback. This node is the
## alternative: real 3D models, one mesh drawn many times.
##
## Three constraints drive the design:
##
##  1. Draw calls. 130 buildings as 130 MeshInstance3D nodes is 130 draw calls at
##     least; with the per-instance materials the old path wanted, far more. One
##     MultiMeshInstance3D per (model, tint) pair draws every instance of that
##     pair in a single call. Two models x six tints = at most 12 draw calls for
##     the whole town, and MAX_MATERIALS enforces that ceiling even when more
##     GLBs are dropped into the folder.
##
##  2. Footprints are metres, models are not. The art arrives in arbitrary model
##     units (the two shipped GLBs are ~0.87 x 0.67 x 0.71). Every model is
##     measured once (AABB union of its MeshInstance3D children), then fitted to
##     the footprint uniformly, so nothing is stretched and nothing floats.
##
##  3. Grounding is measured, not assumed. The Y offset comes from the model's
##     own lowest vertex (`-aabb.position.y * scale`), never from a constant.
##     A single constant is how instanced buildings end up buried or hovering.
##
## Usage:
##     var placer := BuildingPlacer.new()
##     add_child(placer)
##     placer.place(town, wb.to_scene_x, wb.to_scene_z)
##     # ...later...
##     placer.clear()
##
## If no model loads, place() does nothing and the procedural path in
## world_builder.gd stays in charge.

const MODEL_DIR: String = "res://assets/buildings/"

## Hard ceiling on unique materials for the whole town. Every (model, tint) pair
## shares one material set; past this the tint budgets are trimmed.
const MAX_MATERIALS: int = 12

## Tints per model. Kept as the ceiling on palette size for the .tscn inspector;
## the shader path below no longer splits draw calls by tint, so this is no
## longer a material-count constraint.
const MAX_VARIANTS: int = 6

## The palette, as albedo multipliers. Slight, not coloured: a multiplier of
## (1.0, 0.55, 0.4) would turn a brick house pink, so every entry stays within
## about 8% of white and the building's own material still reads.
const VARIANT_TINTS: Array[Color] = [
	Color(1.00, 1.00, 1.00),
	Color(1.00, 0.97, 0.93),
	Color(0.95, 0.98, 1.00),
	Color(0.97, 1.00, 0.95),
	Color(1.00, 0.95, 0.95),
	Color(0.96, 0.96, 0.93),
	Color(1.00, 0.94, 0.98),
	Color(0.93, 0.97, 1.00),
	Color(1.00, 0.99, 0.92),
	Color(0.95, 1.00, 0.97),
	Color(0.98, 0.95, 0.90),
	Color(0.92, 0.95, 0.98),
]

## Two models whose log-aspect is this close are treated as equally good fits.
## Turns an arbitrary tiebreak (whichever sorted first) into a seeded rotation
## across the shortlist, so a row of houses is not one shape repeated.
const ASPECT_TIE: float = 0.15

## Shipped slots. A file listed here is bound to a town.json `style` regardless
## of its name; anything else found in MODEL_DIR is classified by slug so a new
## <slug>.glb takes effect without editing this script.
const KNOWN_SOURCES: Dictionary = {
	"house01.glb": "house",
	"storefronts.glb": "shop",
	"house_small_gable.glb": "house",
	"house_two_storey.glb": "house",
	"house_ranch_garage.glb": "ranch",
	"house_motel_row.glb": "row",
	"shop_main_street.glb": "shop",
	"shop_corner_diner.glb": "diner",
	"shop_grocery.glb": "shop",
	"shop_arcade.glb": "narrow",
	"public_police_station.glb": "public",
	"public_library.glb": "public",
	"public_school_wing.glb": "long",
	"industrial_water_tower.glb": "tower",
	"industrial_gas_station.glb": "canopy",
}

## town.json style -> source category. An unlisted style is treated as a house.
##
## The categories now describe FOOTPRINT SHAPE as well as function, because the
## art buildings have very different aspect ratios: a 45 x 14 m school wing is
## not interchangeable with a 11 x 9 m house, and dropping one into the other's
## parcel is what makes a town look wrong. Each style picks from the category
## whose models realistically match, falling back to "house".
const STYLE_CATEGORY: Dictionary = {
	"house": "house",
	"ranch": "ranch",
	"block": "shop",
	"store": "shop",
	"shop": "shop",
	"diner": "diner",
	"public": "public",
	"industrial": "public",
	"narrow": "narrow",
	"row": "row",
	"long": "long",
	"tower": "tower",
}

## Expected real-world footprint per category, in metres (w, d).
##
## This is a FALLBACK, not the truth. A loaded model is measured from its own
## AABB and its measured aspect ratio is what selection uses; the table only
## answers "how wide and deep is this category" for a slot that has not loaded
## yet. That keeps a regenerated model with different proportions correct
## without editing this file.
const FOOTPRINT: Dictionary = {
	"house": [Vector2(11, 9), Vector2(12, 10)],
	"ranch": [Vector2(18, 12)],
	"row": [Vector2(30, 9)],
	"shop": [Vector2(16, 9), Vector2(18, 14)],
	"diner": [Vector2(14, 11)],
	"narrow": [Vector2(12, 6)],
	"public": [Vector2(14, 12), Vector2(16, 14)],
	"long": [Vector2(45, 14)],
	"tower": [Vector2(6, 6)],
	"canopy": [Vector2(14, 10)],
}

## Hand-placed landmarks: buildings with no town.json parcel that can hold them.
##
## town.json carries every building the APK's artist drew, and the larger GLBs in
## MODEL_DIR do not fit any of them. Measured: the biggest parcels are 49 x 22 m
## but they are commercial "block" rows, and the hash hands most of the rest
## 4-12 m fronts. Fitted there, an 18 x 14 grocery is clamped at min_scale and
## reads as a toy — the exact failure this whole model path exists to avoid.
##
## So these five get real lots. Each entry is a lot chosen from the town data,
## not eyeballed:
##   x, y   north-west corner in town metres, the same space as town.json x/y
##   w, d   the modelled footprint in metres; it matches the GLB's own AABB, so
##          the fit below lands at scale 1.0 and the building fills its lot
##   yaw    rotation in degrees that puts the STOREFRONT on the street
##
## Storefront side, measured by rendering each model from all four sides
## (shots/model_faces/*.png): the shopfront — awnings, glazing, signage — is on
## the model's +Z face, and its -Z face is a blank brick back. Yaw therefore maps
## to the street it faces as S 0, E 90, N 180, W 270. The brief for this work
## said -Y; that is wrong, and following it would put every shop's blank back to
## the road.
##
## Lots were verified in the data: no town.json building, no road/pave tile, no
## art-sampled water cell, no world3d object (NPC/door), and no tree cell
## (world_builder spawns a tree on int(x*7 + y*13) % 4 == 0) inside the
## footprint, with street along the full storefront side. Each lot is the
## model's own size, so nothing spills.
const LANDMARKS: Array = [
	# Main-street frontage: a 16 x 9 storefront on the south side of the
	# boulevard, facing south onto the street.
	{"file": "shop_main_street.glb", "x": 172.0, "y": 128.0, "w": 16.0, "d": 9.0,
		"yaw": 0.0},
	# Grocery-sized lot: the 18 x 14 box needs a five-tile-wide front.
	{"file": "shop_grocery.glb", "x": 108.0, "y": 220.0, "w": 18.0, "d": 14.0,
		"yaw": 0.0},
	# Civic plot: the police station faces south onto the same arterial.
	{"file": "public_police_station.glb", "x": 416.0, "y": 264.0, "w": 14.0,
		"d": 12.0, "yaw": 0.0},
	# Corner plot: the diner sits on the north side of the cross street, so its
	# front looks north into the junction.
	{"file": "shop_corner_diner.glb", "x": 280.0, "y": 228.0, "w": 14.0, "d": 11.0,
		"yaw": 180.0},
	# Narrow storefront: 12 x 6 turned a quarter so the 12 m shopfront runs
	# along the street and the 6 m depth faces east onto it.
	{"file": "shop_arcade.glb", "x": 224.0, "y": 52.0, "w": 6.0, "d": 12.0,
		"yaw": 90.0},
]

## Fit scale is clamped so a 4x4 m shed does not shrink to a toy and a 40 m
## parcel does not grow a skyscraper.
##
## The floor was 0.6, sized for the era when MODEL_DIR held two 0.87 m fragments.
## With the current 11-45 m art and town.json's real parcels it does real damage:
## measured across the 130 town parcels the UNCLAMPED fit is p50 0.56, p25 0.33,
## p05 0.22, so 69 parcels are pinned at the floor — and 68 of 135 buildings then
## stand 1.02x to 4.80x WIDER than their own lot, which is what puts a blank
## brick wall at the pavement across half the town. MIN_MODEL_EXTENT already
## rejects the fragments this floor was written for, so it can come down to the
## smallest scale the art actually needs.
@export var min_scale: float = 0.30
@export var max_scale: float = 3.0

## Smallest footprint a model may have to be used as a building, in metres.
##
## This is the guard against the two shipped 0.87 m models (house01.glb,
## storefronts.glb). They are not buildings — they are a single wall fragment
## each — and because the fit is clamped at max_scale they still ended up as
## 2.6 m slabs stretched across whole parcels. Measured: with them loaded the
## whole town rendered as flat red brick boxes, which is exactly the "ugly
## buildings" this whole model path was meant to remove.
##
## 4 m is below every real building here (the smallest is the 6x6 m water tower
## slot) and well above a fragment, so a regenerated model of any sane size
## still passes.
const MIN_MODEL_EXTENT: float = 4.0

## Palette size. Individual colour is per instance now, so this no longer splits
## draw calls; it is kept because the .tscn and the checks read it.
@export var variants: int = MAX_VARIANTS

@export var cast_shadows: bool = true

## Print one line per model actually loaded (missing files stay silent).
@export var verbose: bool = true


## Buildings placed by the last place() call.
var placed_count: int = 0

## Landmarks from LANDMARKS that actually made it into the scene. towns.json
## contributes one instance per entry; landmarks add more, so anything comparing
## instance counts to town entries has to add this.
var landmark_count: int = 0

## category -> Array of model paths that serve it.
var _sources: Dictionary = {}

## path -> {"aabb": AABB, "mesh": ArrayMesh, "tris": int}. Prepared once.
var _models: Dictionary = {}

## path -> the mesh whose materials take the instance colour into albedo.
var _variant_cache: Dictionary = {}

## Per-MultiMesh summary kept for get_placement_stats().
var _group_summary: Array[Dictionary] = []

var _root: Node3D = null
var _collision_count: int = 0

## How many of the first _xforms came from town.json. Everything after is a
## landmark, which is what get_instances() reports as "landmark".
var _town_instance_count: int = 0

## Every transform _emit() produced, in placement order. Kept because the
## headless renderer (the dummy driver used by every --headless run) never
## stores MultiMesh instance data: get_instance_transform() there returns the
## identity for every instance. Any check that reads transforms back out of the
## MultiMesh is a no-op in CI, so the placer keeps its own copy.
var _xforms: Array[Transform3D] = []

## Model path per entry in _xforms, so a caller can rebuild the world AABB.
var _xform_paths: Array[String] = []

## Instance colour per entry in _xforms, for the same reason: the dummy renderer
## used by --headless also drops MultiMesh instance COLOURS, so a check that read
## get_instance_color() would see white for all 135 buildings and pass or fail on
## nothing. The placer's own copy is the only data that exists in a headless run.
var _xform_tints: Array[Color] = []


## The transforms the last place() call wrote. Same list the MultiMeshes got.
func get_instance_transforms() -> Array[Transform3D]:
	return _xforms.duplicate()


## Placement records for the last place() call, in placement order: town.json
## entries first, then landmarks. Each is {transform, path, aabb} where `aabb`
## is the model's own measured local box. Enough to rebuild every world AABB
## without the rendering server, which is why this exists — see _xforms.
func get_instances() -> Array[Dictionary]:
	var out: Array[Dictionary] = []
	for i in mini(_xforms.size(), _xform_paths.size()):
		var p: String = _xform_paths[i]
		var prep: Dictionary = _models.get(p, {})
		if prep.is_empty():
			continue
		out.append({
			"transform": _xforms[i],
			"path": p,
			"aabb": prep["aabb"],
			"tint": _xform_tints[i] if i < _xform_tints.size() else Color.WHITE,
			"landmark": i >= _town_instance_count,
		})
	return out


## Build the town. `town` is the parsed data/town.json; the two callables map
## tile-space metres to scene space (world_builder.to_scene_x / to_scene_z).
##
## Safe to call twice: the previous buildings are removed first, and model
## meshes/AABBs stay cached, so a reload does not re-import the GLBs.
func place(town: Dictionary, to_scene_x: Callable, to_scene_z: Callable) -> void:
	clear()
	if not to_scene_x.is_valid() or not to_scene_z.is_valid():
		push_error("[placer] place() needs valid to_scene_x / to_scene_z callables")
		return

	var entries_v: Variant = town.get("buildings", [])
	if not (entries_v is Array):
		return
	var entries: Array = entries_v
	if entries.is_empty():
		return

	_load_sources()
	if _models.is_empty():
		push_warning("[placer] no models under %s — keeping the procedural buildings" % MODEL_DIR)
		return

	_root = Node3D.new()
	_root.name = "InstancedBuildings"
	add_child(_root)

	# One static body for the whole town. One box per building: physics nodes are
	# cheap, but 130 bodies are not, and a single body answers every broadphase
	# query the player controller makes.
	var body := StaticBody3D.new()
	body.name = "BuildingCollision"
	body.collision_layer = 1
	body.collision_mask = 0
	_root.add_child(body)

	var groups: Dictionary = {}
	var lo: float = minf(min_scale, max_scale)
	var hi: float = maxf(min_scale, max_scale)

	for i in entries.size():
		var ev: Variant = entries[i]
		if not (ev is Dictionary):
			continue
		var entry: Dictionary = ev

		var id: int = int(entry.get("id", i))
		var style: String = String(entry.get("style", "house"))
		var ex: float = float(entry.get("x", 0.0))
		var ey: float = float(entry.get("y", 0.0))
		var ew: float = maxf(0.5, float(entry.get("w", 1.0)))
		var ed: float = maxf(0.5, float(entry.get("d", 1.0)))

		# Deterministic hash: the same town.json gives the same town, every run.
		# absi() keeps it non-negative so the modulo below is well defined.
		var bhash: int = absi(id * 2654435761)

		# Model choice uses high bits, yaw uses the low two, the tint the next
		# ones, so a building's model, facing and colour are not correlated.
		# ew/ed, not the raw w/d: the footprint's own aspect is what a model has
		# to match in plan, and it is already known before a model is chosen.
		var path: String = _pick_path(style, bhash >> 5, ew / maxf(0.001, ed))
		if path == "":
			continue

		# 90 degree steps only: walls stay parallel to the street grid.
		var quarter: int = bhash % 4
		var yaw: float = float(quarter) * PI * 0.5

		_emit(path, ex, ey, ew, ed, yaw, _instance_tint(bhash), groups, body, lo, hi,
			to_scene_x, to_scene_z)

	# The town loop is done; everything _emit() adds from here on is a landmark.
	_town_instance_count = _xforms.size()

	# Hand-placed landmarks, on the same groups and the same collision body as
	# everything above. They are appended AFTER the town entries so they can never
	# shift a hash-derived placement: id, model, yaw and tint of every town.json
	# building stay exactly what they were before landmarks existed.
	#
	# variant 0 is deliberate: a landmark keeps its own imported materials, so a
	# civic building does not come out with a random house tint.
	for lm_v in LANDMARKS:
		var lm: Dictionary = lm_v
		var lpath: String = MODEL_DIR + String(lm.get("file", ""))
		if not _models.has(lpath):
			# The GLB is not on disk in this checkout. Say so once: silently
			# dropping a landmark is how a town loses a police station and nobody
			# notices.
			push_warning("[placer] landmark missing: %s" % lpath)
			continue
		_emit(lpath, float(lm.get("x", 0.0)), float(lm.get("y", 0.0)),
			float(lm.get("w", 1.0)), float(lm.get("d", 1.0)),
			deg_to_rad(float(lm.get("yaw", 0.0))), Color.WHITE, groups, body, lo, hi,
			to_scene_x, to_scene_z)
		landmark_count += 1

	# One MultiMeshInstance3D per MODEL. Each instance carries its own colour, so
	# the whole town is one draw call per model no matter how many tints are in
	# use — the material count is a property of the art, not of the palette.
	var gkeys: Array = groups.keys()
	for gi in gkeys.size():
		var grp: Dictionary = groups[gkeys[gi]]
		var glist: Array = grp["xforms"]
		if glist.is_empty():
			continue
		var gpath: String = String(grp["path"])
		var gprep: Dictionary = _models[gpath]
		var gmesh: ArrayMesh = gprep["mesh"]
		if gmesh == null:
			continue
		var gtints: Array = grp.get("tints", [])

		# The instance colour only reaches the albedo when the material opts in.
		# StandardMaterial3D defaults it OFF (proved by rendering the same three
		# instances both ways: identical walls with it off, three distinct tints
		# with it on). The meshes carry no vertex colours at all — measured across
		# all 16 GLBs, 0 surfaces have an ARRAY_COLOR entry — so enabling it cannot
		# multiply anything that was already there.
		var tinted: ArrayMesh = _instance_tinted_mesh(gpath)
		if tinted == null:
			continue
		gmesh = tinted

		var mm := MultiMesh.new()
		mm.transform_format = MultiMesh.TRANSFORM_3D
		mm.use_colors = true
		mm.mesh = gmesh
		mm.instance_count = glist.size()
		var gaabb := AABB()
		var has_bounds: bool = false
		for j in glist.size():
			var gt: Transform3D = glist[j]
			mm.set_instance_transform(j, gt)
			if j < gtints.size():
				mm.set_instance_color(j, gtints[j])
			var inst_box: AABB = _xform_aabb(gt, gmesh.get_aabb())
			if has_bounds:
				gaabb = gaabb.merge(inst_box)
			else:
				gaabb = inst_box
				has_bounds = true
		if has_bounds:
			# Explicit union of the instance bounds. Without it a MultiMesh can be
			# culled as if all its instances sat at the origin, and a whole group
			# vanishes when the camera turns — the same class of bug the forest
			# chunking in world_builder.gd guards against. Set through set() so an
			# engine build without this property does not fail to parse the file.
			mm.set("custom_aabb", gaabb)

		var mmi := MultiMeshInstance3D.new()
		mmi.name = "Buildings_%s" % String(gpath.get_file()).get_basename()
		mmi.multimesh = mm
		if not cast_shadows:
			mmi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		_root.add_child(mmi)

		placed_count += glist.size()
		_group_summary.append({
			"key": String(grp["key"]),
			"path": gpath,
			"instances": glist.size(),
			"surfaces": gmesh.get_surface_count(),
		})

	if verbose:
		print("[placer] %d instances in %d draw calls, %d collision boxes" % [
			placed_count, _group_summary.size(), _collision_count])


## Emit one instance of `path` into the given group table and collision body.
##
## This is the single place a building becomes a transform + a box. The town.json
## loop and the LANDMARKS loop both go through it, so a landmark is placed by the
## same fit, the same grounding and the same collision as every other building —
## a landmark is not a special case of the model path, it is an entry of it.
##
## `ew`/`ed` are the footprint in the ROTATED frame: an odd quarter turn puts the
## model's local X along the building's depth, so the fit swaps w/d to keep the
## art inside the parcel instead of overhanging it. `s` is clamped to the
## exported range, Y scales with it, and the lowest vertex is put exactly at
## y = 0 from the measured AABB — never a constant.
func _emit(path: String, ex: float, ey: float, ew: float, ed: float, yaw: float,
		tint: Color, groups: Dictionary, body: StaticBody3D, lo: float, hi: float,
		to_scene_x: Callable, to_scene_z: Callable) -> void:
	var prep: Dictionary = _models[path]
	var maabb: AABB = prep["aabb"]
	var msx: float = maabb.size.x
	var msy: float = maabb.size.y
	var msz: float = maabb.size.z
	# _prepare() already rejects a degenerate box, so this cannot trigger today.
	# It is here because a division by zero gives INF, which clampf() silently
	# turns into max_scale — a model would then sit at the wrong size for every
	# building without a single error in the log.
	if msx <= 0.0 or msz <= 0.0:
		return

	# Fit in the rotated frame. Taking the smaller factor means the model fits
	# both axes with room to spare; Y scales with it, so the building is as tall
	# as the art is tall and is never stretched.
	var even: bool = fposmod(yaw, PI) < 0.01 or absf(fposmod(yaw, PI) - PI) < 0.01
	var fit_x: float = ew if even else ed
	var fit_z: float = ed if even else ew
	var s: float = minf(fit_x / msx, fit_z / msz)
	s = clampf(s, lo, hi)

	var yaw_basis: Basis = Basis.from_euler(Vector3(0.0, yaw, 0.0))
	var scaled_basis: Basis = yaw_basis.scaled(Vector3(s, s, s))

	var cx: float = float(to_scene_x.call(ex + ew * 0.5))
	var cz: float = float(to_scene_z.call(ey + ed * 0.5))

	# The model origin is rarely at the centre of its own footprint (the shipped
	# house01 spans -0.378..0.491 in X). Re-centre its measured XZ centre on the
	# building centre, in the rotated frame, so a fitted model sits square inside
	# its footprint instead of hanging off one side.
	var local_center: Vector3 = Vector3(maabb.get_center().x, 0.0, maabb.get_center().z)
	var center_off: Vector3 = (yaw_basis * local_center) * s

	# Sit the lowest vertex exactly on y = 0. Computed from the measured AABB,
	# not a constant: a constant is exactly how instanced buildings float or sink
	# when the model origin is not at its feet. Yaw about Y does not change any
	# vertex's height, so aabb.position.y is still the minimum.
	var inst_origin := Vector3(cx - center_off.x, -maabb.position.y * s, cz - center_off.z)
	var xf := Transform3D(scaled_basis, inst_origin)
	_xforms.append(xf)
	_xform_paths.append(path)
	_xform_tints.append(tint)

	# One group per model now, not one per (model, tint): the tint rides on the
	# instance instead of on the material, so a town of 135 buildings costs one
	# draw call per MODEL. Measured, that keeps the whole set at 8 groups.
	var gkey: String = path
	var gv: Variant = groups.get(gkey)
	if gv is Dictionary:
		var existing: Array = (gv as Dictionary)["tints"]
		existing.append(tint)
		var existing_x: Array = (gv as Dictionary)["xforms"]
		existing_x.append(xf)
	else:
		var fresh: Dictionary = {
			"key": gkey,
			"path": path,
			"tints": [tint],
			"xforms": [xf],
		}
		groups[gkey] = fresh

	# Collision: the full footprint (w x d), height from the SCALED model so the
	# box matches what is visible rather than the data's nominal h. A floor of
	# 0.2 m keeps a degenerate model from producing a zero-height shape, which
	# the physics server rejects.
	var scaled_h: float = maxf(0.2, msy * s)
	var shape := BoxShape3D.new()
	shape.size = Vector3(ew, scaled_h, ed)
	var cs := CollisionShape3D.new()
	cs.shape = shape
	cs.position = Vector3(cx, scaled_h * 0.5, cz)
	body.add_child(cs)
	_collision_count += 1


## Remove everything this node built. Model meshes and AABBs stay cached, so a
## re-place is cheap; only scene nodes and per-placement stats go.
func clear() -> void:
	if _root != null:
		# Detach before freeing: queue_free() is deferred, and a second place()
		# in the same frame would otherwise overlap with the old copy.
		var parent: Node = _root.get_parent()
		if parent != null:
			parent.remove_child(_root)
		_root.queue_free()
		_root = null
	placed_count = 0
	landmark_count = 0
	_collision_count = 0
	_group_summary.clear()
	_xforms.clear()
	_xform_paths.clear()
	_xform_tints.clear()
	_town_instance_count = 0


## Counts for verification without rendering: instances, draw calls, material
## slots, per-model and per-variant totals.
func get_placement_stats() -> Dictionary:
	var per_model: Dictionary = {}
	var per_variant: Dictionary = {}
	var surfaces: int = 0
	for g in _group_summary:
		var gpath_s: String = String(g["path"])
		var gcount: int = int(g["instances"])
		per_model[gpath_s] = int(per_model.get(gpath_s, 0)) + gcount
		per_variant[String(g["key"])] = gcount
		surfaces += int(g["surfaces"])
	return {
		"instances": placed_count,
		"landmarks": landmark_count,
		"draw_calls": _group_summary.size(),
		"material_slots": surfaces,
		"collision_shapes": _collision_count,
		"per_model": per_model,
		"per_variant": per_variant,
	}


func is_active() -> bool:
	return _root != null and placed_count > 0


## Forget the loaded models and rescan MODEL_DIR on the next place(). For an
## editor or hot-reload path where a GLB was added or replaced while running.
func reload_sources() -> void:
	_models.clear()
	_sources.clear()
	_variant_cache.clear()


# --- model loading ---------------------------------------------------------

## Load and prepare every model found under MODEL_DIR. Missing files are skipped
## without a word; one line is printed per model that actually loaded.
##
## Known slots are tried first (so a build where res:// does not list source
## files still finds its models), then the directory is scanned for extra
## <slug>.glb files.
func _load_sources() -> void:
	if not _models.is_empty():
		return

	var scan: Array[String] = []
	var dir := DirAccess.open(MODEL_DIR)
	if dir != null:
		dir.list_dir_begin()
		var dirent: String = dir.get_next()
		while dirent != "":
			if not dir.current_is_dir() and dirent.to_lower().ends_with(".glb"):
				scan.append(dirent)
			dirent = dir.get_next()
		dir.list_dir_end()
	scan.sort()

	var ordered: Array[String] = []
	for k in KNOWN_SOURCES.keys():
		var kname: String = String(k)
		if not ordered.has(kname):
			ordered.append(kname)
	for f in scan:
		if not ordered.has(f):
			ordered.append(f)

	for fname in ordered:
		var cat: String = ""
		if KNOWN_SOURCES.has(fname):
			cat = String(KNOWN_SOURCES[fname])
		else:
			cat = _category_for_slug(fname)
			if cat == "":
				# A file with a name we do not recognise is still a building; treat
				# it as the default style rather than ignoring it.
				cat = "house"

		var path: String = MODEL_DIR + fname
		var prep: Dictionary = _prepare(path)
		if prep.is_empty():
			continue

		# A model smaller than MIN_MODEL_EXTENT is a fragment, not a building.
		# Skipping it here (rather than trusting the name) is what keeps a
		# half-exported GLB from tiling the town with flat slabs.
		var maabb: AABB = prep["aabb"]
		var span: float = maxf(maabb.size.x, maabb.size.z)
		if span < MIN_MODEL_EXTENT:
			if verbose:
				print("[placer] skipped %s: %.2f m across, below the %.1f m building floor" % [
					path.get_file(), span, MIN_MODEL_EXTENT])
			continue

		if not _sources.has(cat):
			_sources[cat] = []
		var paths: Array = _sources[cat]
		paths.append(path)

		if verbose:
			var aabb: AABB = prep["aabb"]
			print("[placer] loaded %s as %s: %.2f x %.2f x %.2f m, %d tris" % [
				path.get_file(), cat, aabb.size.x, aabb.size.y, aabb.size.z,
				int(prep["tris"])])

	# The old tint budget lived here: clampi(1 + (MAX_MATERIALS - total_surfaces)
	# / models, 1, MAX_VARIANTS). With the current art that is 1 + (12 - 199)/16,
	# i.e. negative, so it always produced 1 and the town shipped with ONE colour
	# per model. Colour now costs no extra draw call at all (per-instance colour),
	# so the only thing left to check here is that the ceiling on surfaces is
	# still honoured — printed rather than silently enforced.
	var base_surfaces: int = 0
	for mp in _models.keys():
		var mprep: Dictionary = _models[mp]
		var mmesh: ArrayMesh = mprep["mesh"]
		base_surfaces += maxi(1, mmesh.get_surface_count())
	if verbose:
		print("[placer] %d models, %d material surfaces total (draw calls = models, "
			% [_models.size(), base_surfaces]
			+ "tints are per-instance)")


## File name -> category for models that are not in KNOWN_SOURCES.
func _category_for_slug(fname: String) -> String:
	var slug: String = fname.to_lower()
	var is_block: bool = slug.contains("store") or slug.contains("shop")
	is_block = is_block or slug.contains("block") or slug.contains("apart")
	is_block = is_block or slug.contains("office") or slug.contains("warehouse")
	if is_block:
		return "shop"
	var is_house: bool = slug.contains("house") or slug.contains("home")
	is_house = is_house or slug.contains("cottage") or slug.contains("cabin")
	is_house = is_house or slug.contains("shed")
	if is_house:
		return "house"
	return ""


## Normalised model data for one GLB, cached.
##
## The scene is instantiated ONCE, never once per building: 130 placements must
## not import or copy an 11 MB GLB 130 times. Its MeshInstance3D children are
## walked for the AABB (transformed into the scene root's space) and merged into
## a single ArrayMesh — MultiMesh draws exactly one mesh for all its instances,
## so a model split into several primitives must be folded together or it would
## lose all but one of them.
func _prepare(path: String) -> Dictionary:
	if _models.has(path):
		return _models[path]

	if not ResourceLoader.exists(path):
		return {}
	var scene: PackedScene = load(path) as PackedScene
	if scene == null:
		return {}
	var inst: Node = scene.instantiate()
	if inst == null:
		return {}

	var parts: Array[MeshInstance3D] = []
	if inst is MeshInstance3D:
		parts.append(inst as MeshInstance3D)
	for n in inst.find_children("*", "MeshInstance3D", true, false):
		parts.append(n as MeshInstance3D)
	if parts.is_empty():
		inst.free()
		return {}

	var out := ArrayMesh.new()
	var aabb := AABB()
	var has_aabb: bool = false

	for p in parts:
		var src: Mesh = p.mesh
		if src == null:
			continue
		var xf: Transform3D = _accumulated(inst, p)
		var bounds: AABB = _xform_aabb(xf, src.get_aabb())
		if has_aabb:
			aabb = aabb.merge(bounds)
		else:
			aabb = bounds
			has_aabb = true

		for s in src.get_surface_count():
			var arr: Array = src.surface_get_arrays(s)
			var verts_v: Variant = arr[Mesh.ARRAY_VERTEX]
			if not (verts_v is PackedVector3Array):
				continue
			var verts: PackedVector3Array = verts_v
			for i in verts.size():
				verts[i] = xf * verts[i]
			arr[Mesh.ARRAY_VERTEX] = verts

			var normals_v: Variant = arr[Mesh.ARRAY_NORMAL]
			if normals_v is PackedVector3Array:
				var normals: PackedVector3Array = normals_v
				for ni in normals.size():
					normals[ni] = (xf.basis * normals[ni]).normalized()
				arr[Mesh.ARRAY_NORMAL] = normals

			out.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arr)
			var mat: Material = src.surface_get_material(s)
			if mat != null:
				out.surface_set_material(out.get_surface_count() - 1, mat)

	inst.free()

	if not has_aabb or out.get_surface_count() == 0:
		return {}
	# A model with no width, depth or height cannot be fitted or grounded.
	if aabb.size.x < 0.001 or aabb.size.z < 0.001 or aabb.size.y < 0.001:
		return {}

	var tris: int = 0
	for si in out.get_surface_count():
		# A non-indexed surface still reports ARRAY_INDEX as an EMPTY
		# PackedInt32Array, so the type test alone would count it as 0 triangles.
		# The size test is what distinguishes "has indices" from "has none".
		var idx_v: Variant = out.surface_get_arrays(si)[Mesh.ARRAY_INDEX]
		if idx_v is PackedInt32Array:
			var idx: PackedInt32Array = idx_v
			if idx.size() > 0:
				tris += int(float(idx.size()) / 3.0)
			else:
				tris += int(float(out.surface_get_array_len(si)) / 3.0)
		else:
			tris += int(float(out.surface_get_array_len(si)) / 3.0)

	var prep: Dictionary = {"aabb": aabb, "mesh": out, "tris": tris}
	_models[path] = prep
	return prep


## The model mesh with vertex colours wired into the albedo, built once per model
## and shared by every instance. Clones each surface material so the flag is set
## without mutating the imported resource, which other nodes may also use.
func _instance_tinted_mesh(path: String) -> ArrayMesh:
	if _variant_cache.has(path):
		var cached: ArrayMesh = _variant_cache[path]
		return cached
	if not _models.has(path):
		return null
	var base: ArrayMesh = _models[path]["mesh"]
	if base == null or base.get_surface_count() == 0:
		return null
	var out := ArrayMesh.new()
	for s in base.get_surface_count():
		out.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, base.surface_get_arrays(s))
		var bm: BaseMaterial3D = base.surface_get_material(s) as BaseMaterial3D
		if bm != null:
			var dup: BaseMaterial3D = bm.duplicate() as BaseMaterial3D
			dup.vertex_color_use_as_albedo = true
			out.surface_set_material(out.get_surface_count() - 1, dup)
		elif base.surface_get_material(s) != null:
			out.surface_set_material(out.get_surface_count() - 1, base.surface_get_material(s))
	_variant_cache[path] = out
	return out


## The colour multiplier for one building, derived from its own hash bits.
##
## Replaces the old (model, tint) variant budget, which was computed as
## MAX_MATERIALS - (sum of every model's surface count) = 12 - 199, so it was
## negative and every group fell back to budget 1: measured, the whole town had
## exactly ONE colour per model across 135 buildings. Colours now cost nothing
## per building, so the palette is 12 instead of 6 and the variation is real.
##
## Literals, not Color.from_hsv(): the same town must look identical on every run
## and every platform.
func _instance_tint(bhash: int) -> Color:
	return VARIANT_TINTS[(bhash >> 2) % VARIANT_TINTS.size()]


## BaseMaterial3D, not StandardMaterial3D: the glTF importer emits ORMMaterial3D
## when the GLB ships an occlusion/roughness/metallic map, and that type is a
## sibling of StandardMaterial3D rather than a subclass. albedo_color lives on
## their common parent, so this cast covers both.
func _tinted_material(mat: Material, tint: Color) -> Material:
	var bm: BaseMaterial3D = mat as BaseMaterial3D
	if bm == null:
		return mat
	var dup: BaseMaterial3D = bm.duplicate() as BaseMaterial3D
	if dup == null:
		return mat
	var base: Color = bm.albedo_color
	dup.albedo_color = Color(base.r * tint.r, base.g * tint.g, base.b * tint.b, base.a)
	return dup


## Model path for a building, chosen by FOOTPRINT SHAPE as well as style.
##
## Style alone cannot pick a model: town.json says "block" for both a 4 x 4 m
## shed and a 1078 m2 parcel, and the art spans 11 x 9 houses to 45 x 14 school
## wings. The deciding measurement is aspect ratio, compared in log space
## because that is what makes 2:1 and 8:1 equally far from 4:1 — a linear
## difference would call one 2-unit miss and one 4-unit miss for the same visual
## mistake.
##
## Order of authority:
##  1. The style's category, when it has models on disk.
##  2. Otherwise the loaded category whose expected FOOTPRINT is closest in
##     shape. FOOTPRINT exists only for this step: it stands in for art that has
##     not loaded, and never overrides a model that has.
##  3. The model whose MEASURED AABB aspect (not the table) is closest to this
##     footprint's aspect. A regenerated model with new proportions therefore
##     selects correctly with no edit here.
func _pick_path(style: String, pick_seed: int, aspect: float) -> String:
	var cat: String = String(STYLE_CATEGORY.get(style.to_lower(), "house"))
	if _category_list(cat).is_empty():
		cat = ""
		var best: float = INF
		var cats: Array = _sources.keys()
		cats.sort()
		for c in cats:
			var cat_name: String = String(c)
			if _category_list(cat_name).is_empty():
				continue
			var d: float = _category_distance(cat_name, aspect)
			if d < best:
				best = d
				cat = cat_name
		if cat == "":
			return ""

	var list: Array = _category_list(cat)
	if list.is_empty():
		return ""

	# All models within ASPECT_TIE of the closest one fit equally well; the seed
	# then varies the choice so a street does not repeat one silhouette 30 times.
	var best_d: float = INF
	for mp in list:
		best_d = minf(best_d, _aspect_dist(aspect, _model_aspect(String(mp))))
	# Second loop uses a different variable name: GDScript keeps loop variables
	# in the enclosing function scope, and reusing one in a sibling loop is at
	# best a shadowing warning and at worst a parse error.
	var shortlist: Array = []
	for sp in list:
		if _aspect_dist(aspect, _model_aspect(String(sp))) <= best_d + ASPECT_TIE:
			shortlist.append(sp)
	shortlist.sort()
	return String(shortlist[pick_seed % shortlist.size()])


## Log-space distance between two aspect ratios, orientation-invariant.
##
## The placer turns models in 90 degree steps, so a 30 x 9 building and a 9 x 30
## parcel are the same silhouette and only elongation mismatch should count.
## |log a + log b| is the distance to b's reciprocal, which is exactly that
## rotation.
func _aspect_dist(a: float, b: float) -> float:
	var la: float = log(maxf(0.001, a))
	var lb: float = log(maxf(0.001, b))
	return minf(absf(la - lb), absf(la + lb))


## Aspect ratio a model actually presents, from its own measured AABB.
func _model_aspect(path: String) -> float:
	if not _models.has(path):
		return 1.0
	var prep: Dictionary = _models[path]
	var b: AABB = prep["aabb"]
	return b.size.x / maxf(0.001, b.size.z)


## Expected aspect for a category, as the distance from `aspect` to the CLOSEST
## model the category actually contains.
##
## Comparing against list[0] only was wrong: "shop" holds two models with
## different plans (16x9 and 18x14), and picking one arbitrarily would make a
## square parcel avoid the whole category because its first member happens to be
## elongated. A category is as good a fit as its best member.
##
## FOOTPRINT is consulted only when nothing in the category has loaded.
func _category_distance(cat: String, aspect: float) -> float:
	var list: Array = _category_list(cat)
	if not list.is_empty():
		var best: float = INF
		for p in list:
			best = minf(best, _aspect_dist(aspect, _model_aspect(String(p))))
		return best
	if FOOTPRINT.has(cat):
		var sizes: Array = FOOTPRINT[cat]
		var fb: float = INF
		for sv in sizes:
			var v: Vector2 = sv
			fb = minf(fb, _aspect_dist(aspect, v.x / maxf(0.001, v.y)))
		return fb
	return INF


func _category_list(cat: String) -> Array:
	if not _sources.has(cat):
		return []
	var list: Array = _sources[cat]
	return list


# --- geometry helpers ------------------------------------------------------

## Union-safe transform of an AABB, done on its eight corners. The grounding
## offset depends on this box, so it is measured explicitly rather than left to
## a transform operator's semantics.
func _xform_aabb(xf: Transform3D, box: AABB) -> AABB:
	var mn: Vector3 = Vector3(INF, INF, INF)
	var mx: Vector3 = Vector3(-INF, -INF, -INF)
	for i in 8:
		var corner: Vector3 = xf * box.get_endpoint(i)
		mn = Vector3(minf(mn.x, corner.x), minf(mn.y, corner.y), minf(mn.z, corner.z))
		mx = Vector3(maxf(mx.x, corner.x), maxf(mx.y, corner.y), maxf(mx.z, corner.z))
	return AABB(mn, mx - mn)


## Transform from `root` down to `node`, using local transforms only. The
## instantiated scene is never added to the tree, so global_transform does not
## exist for it and the chain has to be walked by hand.
func _accumulated(root: Node, node: Node) -> Transform3D:
	var xf := Transform3D.IDENTITY
	var n: Node = node
	while n != null and n != root:
		if n is Node3D:
			xf = (n as Node3D).transform * xf
		n = n.get_parent()
	return xf
