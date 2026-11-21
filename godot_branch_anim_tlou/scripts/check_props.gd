extends SceneTree
## Engine probe: are the street props real models, and are they all still there?
##
## Measures the built town, not the source: for every prop MultiMesh it reports
## the mesh, the instance count and the triangles, and for every instance it
## re-derives the world AABB from the mesh's own bounds and the instance
## transform. That last check is the one that matters — a model fitted with the
## wrong scale is grounded wrong, and "hovering 30 cm" is invisible in a count
## but obvious in a minimum Y.

const DATA := "res://data/world3d.json"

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
	for i in 60:
		await process_frame

	var wb: WorldBuilder = _main.get("builder") as WorldBuilder
	_ok("builder_present", wb != null)
	if wb == null:
		_done()
		return

	var root: Node = wb.get_node_or_null("Props")
	_ok("props_root", root != null, "node=%s" % (root.name if root else "missing"))
	if root == null:
		_done()
		return

	# --- what the data asks for -------------------------------------------
	var f := FileAccess.open(DATA, FileAccess.READ)
	var world: Dictionary = JSON.parse_string(f.get_as_text())
	var want_by_proto: Dictionary = {}
	var sized_total := 0
	for o in (world.get("objects", []) as Array):
		if String(o.get("type", "")) != "Unit":
			continue
		var pr: Variant = o.get("props", null)
		if not (pr is Dictionary) or not pr.has("Proto"):
			continue
		var proto := String(pr["Proto"])
		if not WorldBuilder.PROP_SIZE.has(proto):
			continue
		want_by_proto[proto] = int(want_by_proto.get(proto, 0)) + 1
		sized_total += 1

	# --- what got built ---------------------------------------------------
	var by_proto: Dictionary = {}
	var modelled_instances := 0
	var box_instances := 0
	var draw_calls := 0
	var tris := 0
	var worst_lift := -99.0
	var worst_sink := 99.0
	var bad_ground := 0
	var out_of_world := 0
	var empty_nodes := 0
	var non_mm := 0
	var checked := 0
	var node_lines: Array[String] = []

	for c in root.get_children():
		var mmi := c as MultiMeshInstance3D
		if mmi == null:
			non_mm += 1
			continue
		var mm: MultiMesh = mmi.multimesh
		if mm == null or mm.instance_count == 0:
			empty_nodes += 1
			continue
		var nname := String(mmi.name)
		var is_box := nname == "Props_boxes"
		var mesh: Mesh = mm.mesh
		var mesh_tris := _tris(mesh)
		var surfaces := mesh.get_surface_count()
		if is_box:
			box_instances += mm.instance_count
		else:
			modelled_instances += mm.instance_count
			tris += mesh_tris * mm.instance_count
		draw_calls += surfaces
		by_proto[nname] = mm.instance_count
		node_lines.append("  %-22s inst=%3d surfaces=%d tris/inst=%3d mats=%s" % [
			nname, mm.instance_count, surfaces, mesh_tris, _mats(mesh)])

		if is_box:
			continue
		var mbox: AABB = mesh.get_aabb()
		for i in mm.instance_count:
			var xf: Transform3D = mm.get_instance_transform(i)
			var wbox := _xform_aabb(xf, mbox)
			checked += 1
			worst_lift = maxf(worst_lift, wbox.position.y)
			worst_sink = minf(worst_sink, wbox.position.y)
			if wbox.position.y < -0.02 or wbox.position.y > 0.06:
				bad_ground += 1
			var c2 := wbox.get_center()
			if absf(c2.x) > wb.world_w or absf(c2.z) > wb.world_d:
				out_of_world += 1

	_ok("all_props_draw", non_mm == 0 and empty_nodes == 0,
		"non-multimesh=%d empty=%d" % [non_mm, empty_nodes])
	_ok("no_boxes_left", box_instances == 0,
		"box instances=%d" % box_instances)
	_ok("prop_total", modelled_instances + box_instances == sized_total,
		"built=%d data=%d" % [modelled_instances + box_instances, sized_total])
	_ok("grounded", checked == modelled_instances and bad_ground == 0,
		"checked=%d bad=%d min_y=%.3f max_y=%.3f" % [
			checked, bad_ground, worst_sink, worst_lift])
	_ok("inside_world", out_of_world == 0, "outside=%d" % out_of_world)
	_ok("triangle_budget", tris < 60000, "props tris=%d" % tris)
	_ok("draw_calls", draw_calls <= 40, "draw calls=%d" % draw_calls)

	# Every proto in the data must have produced geometry, whether modelled or
	# as a fallback box: this is the assertion a missing GLB would break.
	var seen: Dictionary = {}
	for k in by_proto.keys():
		var nm := String(k)
		if nm == "Props_boxes":
			continue
		seen[nm] = true
	var missing: Array[String] = []
	for proto_v in want_by_proto.keys():
		var proto := String(proto_v)
		var slug := String(WorldBuilder.PROP_MODEL.get(proto, ""))
		if slug != "" and not seen.has("Props_" + slug):
			missing.append(proto)
	_ok("every_proto_placed", missing.is_empty(),
		"%d protos, missing=%s" % [want_by_proto.size(), str(missing)])

	var stats: Dictionary = wb.prop_stats
	_ok("stats_match_nodes",
		int(stats.get("modelled", -1)) == modelled_instances,
		"stats.modelled=%d nodes=%d" % [int(stats.get("modelled", -1)), modelled_instances])

	print("")
	print("PROPS BY TYPE")
	var keys: Array = by_proto.keys()
	keys.sort()
	var total := 0
	for k in keys:
		var proto := _proto_for_node(String(k), want_by_proto)
		total += int(by_proto[k])
		print("  %-18s %-18s %4d" % [String(k), proto, int(by_proto[k])])
	for line in node_lines:
		print(line)
	print("")
	print("modelled=%d  boxes=%d  total=%d  tris=%d  draw_calls=%d" % [
		modelled_instances, box_instances, modelled_instances + box_instances,
		tris, draw_calls])
	_done()


func _proto_for_node(node_name: String, want: Dictionary) -> String:
	for proto_v in want.keys():
		var slug := String(WorldBuilder.PROP_MODEL.get(String(proto_v), ""))
		if slug != "" and node_name == "Props_" + slug:
			return String(proto_v)
	return "?"


func _tris(mesh: Mesh) -> int:
	var n := 0
	for si in mesh.get_surface_count():
		var idx: PackedInt32Array = mesh.surface_get_arrays(si)[Mesh.ARRAY_INDEX]
		if idx.size() > 0:
			n += int(float(idx.size()) / 3.0)
		else:
			n += int(float(mesh.surface_get_array_len(si)) / 3.0)
	return n


func _mats(mesh: Mesh) -> String:
	var out: Array[String] = []
	for si in mesh.get_surface_count():
		var m := mesh.surface_get_material(si)
		out.append(m.resource_name if m else "?")
	return ",".join(out)


func _xform_aabb(xf: Transform3D, box: AABB) -> AABB:
	var mn := Vector3(INF, INF, INF)
	var mx := Vector3(-INF, -INF, -INF)
	for i in 8:
		var corner := xf * box.get_endpoint(i)
		mn = Vector3(minf(mn.x, corner.x), minf(mn.y, corner.y), minf(mn.z, corner.z))
		mx = Vector3(maxf(mx.x, corner.x), maxf(mx.y, corner.y), maxf(mx.z, corner.z))
	return AABB(mn, mx - mn)


func _ok(label: String, cond: bool, detail: String = "") -> void:
	if cond:
		_pass += 1
		print("PASS %s %s" % [label, detail])
	else:
		_fail += 1
		print("FAIL %s %s" % [label, detail])


func _done() -> void:
	print("PROPS RESULT: %s %d/%d" % ["OK" if _fail == 0 else "FAIL",
		_pass, _pass + _fail])
	quit()