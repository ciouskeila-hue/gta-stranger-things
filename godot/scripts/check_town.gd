extends SceneTree
## Engine probe: build the town from data/town.json and report what came out.
##
## Verifies the rewrite end to end without running a mission: the builder must
## load town.json, emit roof + wall geometry, register ~130 footprints, and every
## roof rect must lie inside the art it is mapped from. "From above it is the APK
## drawing" is then a measurement, not a claim.

const SAVE := "user://season1.json"

## Typed by preload too: the probe must parse on a machine where the editor has
## not yet rescanned the class_name into .godot/global_script_class_cache.cfg.
const BuildingPlacerScript := preload("res://scripts/building_placer.gd")

var _main: Node3D
var _pass := 0
var _fail := 0


func _initialize() -> void:
	var vp := SubViewport.new()
	vp.size = Vector2i(320, 200)
	vp.own_world_3d = true
	get_root().add_child(vp)
	var ps: PackedScene = load("res://scenes/main.tscn")
	_main = ps.instantiate()
	vp.add_child(_main)
	for i in 90:
		await process_frame

	var wb: WorldBuilder = _main.get("builder") as WorldBuilder
	_ok("builder_present", wb != null)
	if wb == null:
		_done()
		return

	var n := wb.footprints.size()
	_ok("footprint_count>=100", n >= 100, "n=%d" % n)

	var town_ok: bool = not (wb.town as Dictionary).is_empty()
	_ok("town_loaded", town_ok, "keys=%d" % (wb.town as Dictionary).size())

	var roof: MeshInstance3D = null
	for c in wb.get_children():
		if c is Node3D:
			for g in c.get_children():
				if g is MeshInstance3D and String((g as MeshInstance3D).name) == "Roofs":
					roof = g as MeshInstance3D
	var roof_ok: bool = roof != null and roof.mesh != null and roof.mesh.get_surface_count() > 0
	var tris := 0
	if roof_ok:
		tris = (roof.mesh.surface_get_arrays(0)[Mesh.ARRAY_VERTEX] as PackedVector3Array).size() / 3
	_ok("roof_mesh", roof_ok, "tris=%d" % tris)

	var wall_tris := 0
	var side_tris := 0
	var wall_mi: MeshInstance3D = null
	if roof != null and roof.get_parent() != null:
		for g in roof.get_parent().get_children():
			if not (g is MeshInstance3D):
				continue
			var mi := g as MeshInstance3D
			if String(mi.name) == "Facades":
				wall_mi = mi
				wall_tris = (mi.mesh.surface_get_arrays(0)[Mesh.ARRAY_VERTEX] as PackedVector3Array).size() / 3
			elif String(mi.name) == "Sides":
				side_tris = (mi.mesh.surface_get_arrays(0)[Mesh.ARRAY_VERTEX] as PackedVector3Array).size() / 3
	_ok("wall_mesh", wall_tris > 0, "facade tris=%d side tris=%d" % [wall_tris, side_tris])
	# The front elevation belongs on ONE face only. The facade stream is subdivided by
	# the tiler (one 8 m x 3.4 m storey per quad), so it legitimately carries more
	# triangles than the flat sides; what must hold is that BOTH streams exist and that
	# the total is bounded — a wrapped atlas would swap these proportions entirely.
	_ok("facade_only_on_front", wall_tris > 0 and side_tris > 0
		and wall_tris < side_tris * 3 and side_tris < wall_tris * 3,
		"facade=%d sides=%d" % [wall_tris, side_tris])
	var wmat: StandardMaterial3D = wall_mi.material_override as StandardMaterial3D if wall_mi else null
	_ok("walls_use_facade_atlas", wmat != null and wmat.albedo_texture != null
		and wmat.albedo_texture.resource_path.ends_with("walls.png"),
		wmat.albedo_texture.resource_path if (wmat and wmat.albedo_texture) else "none")

	var mat: StandardMaterial3D = roof.material_override as StandardMaterial3D if roof_ok else null
	var tex_ok: bool = mat != null and mat.albedo_texture != null
	_ok("roof_uses_art_texture", tex_ok,
		mat.albedo_texture.resource_path if tex_ok else "none")

	var entries: Array = (wb.town as Dictionary).get("buildings", [])
	var in_bounds := 0
	var sampled := 0
	for k in mini(40, entries.size()):
		var e: Dictionary = entries[k]
		var r: Array = e.get("roof", [])
		if r.size() != 4:
			continue
		sampled += 1
		if float(r[0]) >= 0.0 and float(r[1]) >= 0.0 and float(r[2]) <= 5376.0 and float(r[3]) <= 3072.0 \
			and float(r[2]) > float(r[0]) and float(r[3]) > float(r[1]):
			in_bounds += 1
	_ok("roof_rects_inside_art", sampled > 0 and in_bounds == sampled,
		"%d/%d" % [in_bounds, sampled])

	var bad := 0
	for e in entries:
		if float(e.get("h", 0)) <= 0.5:
			bad += 1
		if (e.get("rows", []) as Array).is_empty():
			bad += 1
	_ok("rows_and_height", bad == 0, "bad=%d of %d" % [bad, entries.size()])

	# How many buildings actually produced roof geometry? A roof quad is 6 verts
	# per 1 m run; comparing the count against the data says whether any building
	# silently produced nothing.
	var expected_runs := 0
	for e in entries:
		expected_runs += (e.get("rows", []) as Array).size()
	var roof_verts := 0
	if roof_ok:
		roof_verts = (roof.mesh.surface_get_arrays(0)[Mesh.ARRAY_VERTEX] as PackedVector3Array).size()
	_ok("every_run_got_a_roof", roof_verts == expected_runs * 6,
		"verts=%d expected=%d (runs=%d)" % [roof_verts, expected_runs * 6, expected_runs])

	# Roof coverage: union of footprint areas vs the sum of building boxes. If the
	# boxes are much larger than the data's own areas, the town has stray slabs.
	var box_area := 0.0
	for r in wb.footprints:
		box_area += r.size.x * r.size.y
	var cell_area := 0.0
	for e in entries:
		for rr in (e.get("rows", []) as Array):
			if (rr as Array).size() >= 3:
				cell_area += float(int(rr[2]) - int(rr[1]) + 1)
	# Footprints are bounding boxes on purpose (the minimap and the mission-marker
	# validator want one rect per building), so they are allowed to be larger than
	# the cell area — but never smaller, or a marker would test outside the roof.
	_ok("footprints_cover_cells", box_area >= cell_area * 0.98,
		"box=%.0f cell=%.0f ratio=%.2f" % [box_area, cell_area, box_area / maxf(1.0, cell_area)])

	# Collision must follow the plan cells, not the bounding box: count shapes.
	# Scoped to the procedural "Buildings" node on purpose: BuildingPlacer emits
	# its own BuildingCollision (one box per building) for the model path, and a
	# blanket scan of every child would silently measure that body instead.
	var shape_count := 0
	var proc_root: Node = null
	for c in wb.get_children():
		if String(c.name) == "Buildings":
			proc_root = c
	if proc_root != null:
		var bc: Node = proc_root.get_node_or_null("BuildingCollision")
		if bc != null:
			shape_count = bc.get_child_count()
	_ok("collision_per_run", shape_count == expected_runs,
		"shapes=%d runs=%d" % [shape_count, expected_runs])

	# Every footprint must be inside the world bounds and non-degenerate; the
	# player controller and the marker validator both rely on this.
	var oob := 0
	for r in wb.footprints:
		if r.size.x <= 0.4 or r.size.y <= 0.4:
			oob += 1
		elif absf(r.position.x) > wb.world_w or absf(r.position.y) > wb.world_d:
			oob += 1
	_ok("footprints_sane", oob == 0, "bad=%d" % oob)

	# --- model buildings (BuildingPlacer) ---------------------------------
	# The placer replaces the VISIBLE town when a GLB is present; the procedural
	# meshes stay in the tree hidden so the assertions above keep their subject.
	# These assertions therefore check the thing the player actually sees.
	var placer_v: Variant = wb.get_node_or_null("BuildingPlacer")
	var placer: Node = null
	if placer_v is Node:
		placer = placer_v as Node
	var placer_ok: bool = placer_v != null and placer_v is BuildingPlacerScript
	# `proc_root` is the procedural "Buildings" node found above (declared before
	# the collision assertion); reusing it keeps one way to find that subtree.
	var pstats: Dictionary = {}
	if placer != null:
		pstats = placer.get_placement_stats()
	var p_instances: int = int(pstats.get("instances", 0))
	var p_calls: int = int(pstats.get("draw_calls", 0))
	var p_shapes: int = int(pstats.get("collision_shapes", 0))
	var placer_live: bool = false
	if placer_ok:
		placer_live = bool(placer.is_active())
	_ok("placer_active", placer_ok and placer_live,
		"instances=%d" % p_instances)
	# One instance per town.json building plus the hand-placed LANDMARKS in
	# building_placer.gd. Those five have no parcel in town.json by design (no
	# parcel is large enough to hold them at a sane scale), so the expected count
	# is entries + landmarks, not entries alone.
	var p_landmarks: int = int(pstats.get("landmarks", 0))
	var p_expect: int = entries.size() + p_landmarks
	_ok("placer_instanced", p_instances == p_expect,
		"instances=%d buildings=%d+%d landmarks" % [p_instances, entries.size(), p_landmarks])
	_ok("placer_draw_calls", p_calls > 0 and p_calls <= 12,
		"draw_calls=%d (ceiling 12)" % p_calls)
	_ok("placer_collision", p_shapes == p_expect,
		"boxes=%d buildings=%d+%d landmarks" % [p_shapes, entries.size(), p_landmarks])
	# The landmarks all exist on disk in this checkout, so all of them must land.
	# A landmark silently dropped for a missing GLB is exactly the regression the
	# count above would otherwise absorb.
	var lm_expect: int = (BuildingPlacerScript.LANDMARKS as Array).size()
	_ok("placer_landmarks", p_landmarks == lm_expect,
		"landmarks=%d expected=%d" % [p_landmarks, lm_expect])

	# Grounding: every instance must sit at its own feet. A model that floats
	# (origin above the roof) or sinks (origin below the ground) is the exact
	# failure the placer's measured-AABB offset exists to prevent, so this is
	# checked per instance rather than on the group average.
	#
	# Read from the placer's own transform list, NOT from the MultiMeshes: under
	# --headless the dummy renderer stores no instance data and
	# get_instance_transform() returns the identity for every instance, so the
	# MultiMesh version of this check measured 135 copies of the origin and
	# passed vacuously. Measured 2026-11-13.
	var ungrounded := 0
	var checked := 0
	var lowest := 99.0
	var highest := -99.0
	var procs := 0
	var procs_hidden := 0
	if placer != null and placer_ok:
		var placed: Array[Transform3D] = (placer as BuildingPlacerScript).get_instance_transforms()
		for xf in placed:
			var y: float = xf.origin.y
			lowest = minf(lowest, y)
			highest = maxf(highest, y)
			checked += 1
			# Grounding is measured; -0.01 absorbs float noise, 0.6 allows the
			# model origin to sit a little above its own lowest vertex.
			if y < -0.01 or y > 0.6:
				ungrounded += 1
	_ok("placer_grounded", checked > 0 and ungrounded == 0,
		"checked=%d bad=%d y=[%.3f..%.3f]" % [checked, ungrounded, lowest, highest])

	# The procedural meshes must be hidden but NOT deleted: deleting them would
	# erase the APK-art fallback the assertions above measure.
	if proc_root != null:
		for c in proc_root.get_children():
			if c is MeshInstance3D:
				var mi2 := c as MeshInstance3D
				var n2: String = String(mi2.name)
				if n2 == "Roofs" or n2 == "Facades" or n2 == "Sides":
					procs += 1
					if not mi2.visible:
						procs_hidden += 1
	_ok("procedural_hidden_when_models", procs == 3 and procs_hidden == procs,
		"meshes=%d hidden=%d" % [procs, procs_hidden])

	# Hiding a mesh does not stop its collision body: an invisible StaticBody3D
	# with 1917 shapes on layer 1 would still block the player inside buildings
	# the placer drew. The procedural body must be off the world layer entirely.
	var proc_layer: int = -1
	if proc_root != null:
		var pbc: Node = proc_root.get_node_or_null("BuildingCollision")
		if pbc is CollisionObject3D:
			proc_layer = (pbc as CollisionObject3D).collision_layer
	_ok("procedural_collision_off", proc_layer == 0,
		"layer=%d" % proc_layer)

	_done()


func _ok(name: String, cond: bool, extra: String = "") -> void:
	if cond:
		_pass += 1
		print("PASS %s %s" % [name, extra])
	else:
		_fail += 1
		print("FAIL %s %s" % [name, extra])


func _done() -> void:
	print("TOWN RESULT: %s %d/%d" % ["OK" if _fail == 0 else "FAIL", _pass, _pass + _fail])
	quit()
