extends SceneTree
## Frames the hedge runs that data/hedges.json actually produced.
##
## Four shots: eye level across the spawn-street hedge at 4 m, the same at 15 m,
## a three-quarter view of the longest run so a bare box has nowhere to hide,
## and a top-down of the same cluster. Writes res://shots/hedges/.
##
## Run windowed (Vulkan); --headless draws nothing.

const OUT := "res://shots/hedges"

var _log: FileAccess
var _main: Node3D


func _say(s: String) -> void:
	print(s)
	if _log:
		_log.store_line(s)
		_log.flush()


func _initialize() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	_log = FileAccess.open(ProjectSettings.globalize_path(OUT.path_join("log.txt")),
			FileAccess.WRITE)
	_main = load("res://scenes/main.tscn").instantiate()
	root.add_child(_main)
	for i in 70:
		await process_frame
	var hud := _main.get("hud") as CanvasLayer
	if hud:
		hud.visible = false

	# The ground shader (assets/world/ground.gdshader) is being rewritten by
	# another agent right now and currently fails to compile on an undeclared
	# `keep`, which renders the whole floor blown-out white and throws the
	# ambient off every hedge measurement. This probe is about the hedges, so
	# point the ground at a plain textured material here only — the scene's own
	# material is untouched.
	var ground := _main.find_child("Ground", true, false) as MeshInstance3D
	if ground:
		var plain := StandardMaterial3D.new()
		# The CLEANED atlas, which is what main.gd actually uses: it has the
		# painted hedge glyphs inpainted away. hawkins_world.png still carries
		# them, and overriding with it put big green chevrons back on the road —
		# the exact thing this work replaces — and made the frames dishonest.
		if ResourceLoader.exists("res://assets/world/hawkins_world.clean.png"):
			plain.albedo_texture = load("res://assets/world/hawkins_world.clean.png")
		else:
			plain.albedo_texture = load("res://assets/world/hawkins_world.png")
		plain.roughness = 0.97
		plain.metallic = 0.0
		plain.texture_filter = BaseMaterial3D.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS_ANISOTROPIC
		ground.material_override = plain
		_say("ground overridden to plain art for this probe")

	var runs := _runs()
	if runs.is_empty():
		_say("NO HEDGE RUNS")
		quit(1)
		return

	# Longest run in the file, and the longest one near the spawn corner.
	runs.sort_custom(func(a, b): return float(a["len"]) > float(b["len"]))
	var longest: Dictionary = runs[0]
	_say("longest run temp %s" % [str(longest)])
	for r in runs:
		_say("run x=%.1f y=%.1f len=%.1f wid=%.1f deg=%.1f" % [
			float(r["x"]), float(r["y"]), float(r["len"]), float(r["wid"]), float(r["deg"])])

	# The run's long axis follows `deg` in TOWN space (+x toward +y). Stand
	# PERPENDICULAR to that axis, not along it: the first version of this probe
	# put the camera inside the run and framed its own interior.
	var lx := to_sx(float(longest["x"]))
	var lz := to_sz(float(longest["y"]))
	var deg := deg_to_rad(float(longest["deg"]))
	var axis := Vector3(cos(deg), 0.0, sin(deg))
	var perp := Vector3(-axis.z, 0.0, axis.x) * signf(axis.z + 0.001)
	var half_len := float(longest["len"]) * 0.5
	_say("longest run centre %s axis %s perp %s" % [str(Vector3(lx, 0, lz)),
		str(axis), str(perp)])
	# Near the run's mid-length, 5 m out, at eye height: the player's view.
	await _eye(Vector3(lx, 0.0, lz) + perp * 5.0, Vector3(lx, 1.0, lz),
		"a_eye_perp_5m")
	# 14 m out and toward one end, which shows the END CAP and the ground line.
	await _eye(Vector3(lx, 0.0, lz) + perp * 13.0 + axis * (half_len + 3.0),
		Vector3(lx, 1.0, lz), "b_eye_perp_13m")
	# Low, 3 m out: is the bottom edge on the ground or floating?
	await _eye(Vector3(lx, 0.0, lz) + perp * 3.0, Vector3(lx, 0.4, lz), "c_eye_ground")

	# The same 5 m pose with the sun's shadow off. The 5 m frame has a black
	# band across the hedge's lower third; this says whether that is the
	# hedge's own cast shadow (expected, and it is the sun's) or something the
	# geometry is doing (not expected).
	var sun2 := _main.get("sun") as DirectionalLight3D
	if sun2:
		sun2.shadow_enabled = false
	await _eye(Vector3(lx, 0.0, lz) + perp * 5.0, Vector3(lx, 1.0, lz),
		"a2_eye_perp_5m_noshadow")
	if sun2:
		sun2.shadow_enabled = true

	# Top-down over the same run, close enough that one tile is a quarter frame:
	# at 22 m the whole run was a few pixels wide and any recurrence along it
	# read as stripes. At 9 m a tile is ~170 px, so a groove or a stretched leaf
	# is unambiguous.
	for d in [9.0, 22.0]:
		var top := Camera3D.new()
		top.fov = 50.0
		top.far = 2000.0
		root.add_child(top)
		top.current = true
		top.global_position = Vector3(lx, d, lz + 4.0)
		top.look_at(Vector3(lx, 0.0, lz + 4.0), Vector3.FORWARD)
		for i in 8:
			await process_frame
		await RenderingServer.frame_post_draw
		var img: Image = root.get_texture().get_image()
		img.save_png(ProjectSettings.globalize_path(
			OUT.path_join("d_top_%.0fm.png" % d)))
		_say("SHOT d_top_%.0fm" % d)
		top.queue_free()

	# Close top-down, and the same frame with the sun's shadows off. Alternating
	# bands down a continuous run are either self-shadow acne or faces being
	# culled; the pair of shots says which without argument.
	for shadows in [true, false]:
		var sun := _main.get("sun") as DirectionalLight3D
		if sun:
			sun.shadow_enabled = shadows
		var ncam := Camera3D.new()
		ncam.fov = 28.0
		ncam.far = 2000.0
		root.add_child(ncam)
		ncam.current = true
		ncam.global_position = Vector3(lx, 4.0, lz + 3.0)
		ncam.look_at(Vector3(lx, 0.0, lz + 3.0), Vector3.FORWARD)
		for i in 8:
			await process_frame
		await RenderingServer.frame_post_draw
		var nimg: Image = root.get_texture().get_image()
		var tag := "f_close_top_noshadow"
		if shadows:
			tag = "f_close_top_shadows"
		nimg.save_png(ProjectSettings.globalize_path(OUT.path_join(tag + ".png")))
		_say("SHOT f_close_top shadows=%s" % [shadows])
		ncam.queue_free()
	if _main.get("sun"):
		(_main.get("sun") as DirectionalLight3D).shadow_enabled = true

	# Three-quarter view along the run at 8 m: the pose that shows a groove
	# between tiles, a floating base, or a mismatch with the ground.
	var qcam := Camera3D.new()
	qcam.fov = 60.0
	qcam.far = 2000.0
	root.add_child(qcam)
	qcam.current = true
	qcam.global_position = Vector3(lx, 2.2, lz - 8.0)
	qcam.look_at(Vector3(lx, 0.9, lz + 4.0), Vector3.UP)
	for i in 8:
		await process_frame
	await RenderingServer.frame_post_draw
	var qimg: Image = root.get_texture().get_image()
	qimg.save_png(ProjectSettings.globalize_path(OUT.path_join("e_along_run.png")))
	_say("SHOT e_along_run")

	# Eye level from the STREET, at real player eye height, looking along the
	# pavement the way a player walks it. This is the frame the complaint was
	# about: hedge instead of chevrons.
	var walk := [
		[Vector2(408.7, 135.9), 0.0],
		[Vector2(599.9, 144.6), 0.0],
		[Vector2(349.9, 36.7), 90.0],
	]
	for i in walk.size():
		var item: Array = walk[i]
		var t: Vector2 = item[0]
		var look_deg := float(item[1])
		var wx := t.x - 336.0
		var wz := t.y - 192.0
		var lx2 := cos(deg_to_rad(look_deg))
		var lz2 := sin(deg_to_rad(look_deg))
		# Stand 6 m off the run's centre line at eye height, look past it.
		await _eye(Vector3(wx - lz2 * 6.0, 0.0, wz + lx2 * 6.0),
			Vector3(wx + lx2 * 4.0, 0.9, wz + lz2 * 4.0), "s%d_street" % i)
		await _eye(Vector3(wx - lz2 * 2.2, 0.0, wz + lx2 * 2.2),
			Vector3(wx + lx2 * 14.0, 0.8, wz + lz2 * 14.0), "s%d_along" % i)

	_dump_instances()
	_check_overlaps()

	_say("DONE")
	quit(0)


## Do any hedge run's corners land inside a building footprint? The hedge pass
## runs after the buildings and does not consult them, so this is the only
## check that a hedge is not standing inside a wall. Run boxes are compared as
## their OWN rotated footprint against the builder's scene-space Rect2 list.
func _check_overlaps() -> void:
	# main.gd keeps the builder as `builder`, under the "World" node.
	var wb: Node = _main.get("builder")
	if wb == null:
		_say("check: no WorldBuilder on Main.builder, overlap check skipped")
		return
	var fp_v: Variant = wb.get("footprints")
	if not (fp_v is Array):
		_say("check: WorldBuilder has no footprints array, skipped")
		return
	var fp: Array = fp_v
	_say("check: %d building footprints in scene space" % fp.size())
	var hits := 0
	for r in _runs():
		var cx := float(r["x"]) - 336.0
		var cz := float(r["y"]) - 192.0
		var a := deg_to_rad(float(r["deg"]))
		var dx := cos(a)
		var dz := sin(a)
		var hl := float(r["len"]) * 0.5
		var hw := float(r["wid"]) * 0.5
		var bad := 0
		for t in [-1.0, 0.0, 1.0]:
			for s in [-1.0, 0.0, 1.0]:
				var tx: float = cx + dx * hl * float(t) - dz * hw * float(s)
				var tz: float = cz + dz * hl * float(t) + dx * hw * float(s)
				for rect_v in fp:
					var rect: Rect2 = rect_v
					if rect.has_point(Vector2(tx, tz)):
						bad += 1
						break
		if bad > 0:
			hits += 1
			_say("  OVERLAP town (%.1f,%.1f) len %.1f wid %.1f: %d/9 sample points in a building" % [
				float(r["x"]), float(r["y"]), float(r["len"]), float(r["wid"]), bad])
	_say("check: %d of %d runs have a sample point inside a building" % [hits, _runs().size()])


## Print consecutive instance origins of the chunk holding the longest run, so
## "the tiles look gappy" can be measured instead of guessed at.
func _dump_instances() -> void:
	var hedge_root := _main.find_child("Hedges", true, false)
	if hedge_root == null:
		_say("no Hedges node")
		return
	for c in hedge_root.get_children():
		var mmi := c as MultiMeshInstance3D
		if mmi == null:
			continue
		var mm := mmi.multimesh
		_say("%s: %d instances" % [mmi.name, mm.instance_count])
		if mmi.name != "Hedge_-3_0":
			continue
		var mesh_aabb: AABB = mm.mesh.get_aabb()
		_say("tile mesh aabb %s size %s" % [str(mesh_aabb.position), str(mesh_aabb.size)])
		for i in mini(4, mm.instance_count):
			var xf := mm.get_instance_transform(i)
			var s := xf.basis.get_scale()
			_say("  [%d] origin %s  scale %s" % [i, str(xf.origin), str(s)])
			if i > 0:
				var prev := mm.get_instance_transform(i - 1)
				_say("       step %.3f m" % [xf.origin.distance_to(prev.origin)])
			# The actual world extents of this tile, from its own mesh AABB.
			var mn := Vector3(INF, INF, INF)
			var mx := Vector3(-INF, -INF, -INF)
			for k in 8:
				var w: Vector3 = xf * mesh_aabb.get_endpoint(k)
				mn = Vector3(minf(mn.x, w.x), minf(mn.y, w.y), minf(mn.z, w.z))
				mx = Vector3(maxf(mx.x, w.x), maxf(mx.y, w.y), maxf(mx.z, w.z))
			_say("       world x %.2f..%.2f  y %.2f..%.2f  z %.2f..%.2f" % [
				mn.x, mx.x, mn.y, mx.y, mn.z, mx.z])


func _eye(pos: Vector3, look: Vector3, tag: String) -> void:
	var cam := Camera3D.new()
	cam.fov = 60.0
	cam.far = 2000.0
	root.add_child(cam)
	cam.current = true
	cam.global_position = Vector3(pos.x, 1.35, pos.z)
	cam.look_at(Vector3(look.x, look.y, look.z), Vector3.UP)
	for i in 8:
		await process_frame
	await RenderingServer.frame_post_draw
	var img: Image = root.get_texture().get_image()
	img.save_png(ProjectSettings.globalize_path(OUT.path_join(tag + ".png")))
	_say("SHOT %s at %s" % [tag, str(cam.global_position)])
	cam.queue_free()


func _runs() -> Array:
	var f := FileAccess.open("res://data/hedges.json", FileAccess.READ)
	if f == null:
		return []
	var v: Variant = JSON.parse_string(f.get_as_text())
	if not (v is Array):
		return []
	var out: Array = []
	for e in (v as Array):
		if e is Dictionary:
			out.append(e)
	return out


func to_sx(tx: float) -> float:
	return tx - 336.0


func to_sz(ty: float) -> float:
	return ty - 192.0
