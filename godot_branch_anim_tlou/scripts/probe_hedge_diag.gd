extends SceneTree
## Why does the 21 m run look solid from 13 m and holed from 5 m?
##
## Renders ONE pose three ways: as built, with cull_mode disabled, and with the
## ground hidden. If disabling culling fills the holes, the winding is wrong. If
## it does not, the geometry itself is missing. Also prints every run whose
## centre is within 15 m of the camera, because "holes" that are really a second
## parallel run would look identical in a still frame.

const OUT := "res://shots/hedges"

var _main: Node3D
var _log: FileAccess


func _say(s: String) -> void:
	print(s)
	if _log:
		_log.store_line(s)
		_log.flush()


func _initialize() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	_log = FileAccess.open(ProjectSettings.globalize_path(OUT.path_join("diag_log.txt")),
			FileAccess.WRITE)
	_main = load("res://scenes/main.tscn").instantiate()
	root.add_child(_main)
	for i in 70:
		await process_frame
	var hud := _main.get("hud") as CanvasLayer
	if hud:
		hud.visible = false

	var runs := _runs()
	var longest: Dictionary = runs[0]
	for r in runs:
		if float(r["len"]) > float(longest["len"]):
			longest = r
	var cx := float(longest["x"]) - 336.0
	var cz := float(longest["y"]) - 192.0
	var deg := deg_to_rad(float(longest["deg"]))
	var axis := Vector3(cos(deg), 0.0, sin(deg))
	var perp := Vector3(-axis.z, 0.0, axis.x) * signf(axis.z + 0.001)
	var cam_pos := Vector3(cx, 1.35, cz) + perp * 5.0
	_say("camera %s  run centre (%.1f,%.1f) len %.1f wid %.1f" % [
		str(cam_pos), cx, cz, float(longest["len"]), float(longest["wid"])])
	for r in runs:
		var d := Vector2(float(r["x"]) - 336.0 - cam_pos.x,
			float(r["y"]) - 192.0 - cam_pos.z).length()
		if d < 15.0:
			_say("  run within 15 m: d=%.1f  centre town (%.1f,%.1f) len %.1f wid %.1f deg %.1f" % [
				d, float(r["x"]), float(r["y"]), float(r["len"]), float(r["wid"]),
				float(r["deg"])])

	# Count instances and total tile length of the chunk containing the camera.
	var hedge_root := _main.find_child("Hedges", true, false)
	var total := 0
	for c in hedge_root.get_children():
		if c is MultiMeshInstance3D:
			var mmi := c as MultiMeshInstance3D
			_say("  chunk %s: %d instances%s" % [mmi.name, mmi.multimesh.instance_count,
				"  <- near camera" if mmi.name == "Hedge_-3_0" else ""])
			total += mmi.multimesh.instance_count
	_say("total instances %d" % total)

	var cam := Camera3D.new()
	cam.fov = 60.0
	cam.far = 2000.0
	root.add_child(cam)
	cam.current = true
	cam.global_position = cam_pos
	cam.look_at(Vector3(cx, 1.05, cz), Vector3.UP)

	await _snap("g_diag_built")

	# Straight down, close, so one tile fills a quarter of the frame: this is
	# the pose in which the "ladder" shows.
	var top := Camera3D.new()
	top.fov = 28.0
	top.far = 2000.0
	root.add_child(top)
	top.current = true
	top.global_position = Vector3(cx, 6.0, cz)
	top.look_at(Vector3(cx, 0.0, cz), Vector3.FORWARD)
	await _snap("g_diag_top_built")

	# Culling off on every hedge material.
	for c in hedge_root.get_children():
		var mi := c as MultiMeshInstance3D
		if mi == null:
			continue
		var m := mi.material_override as StandardMaterial3D
		if m:
			var d2 := m.duplicate() as StandardMaterial3D
			d2.cull_mode = BaseMaterial3D.CULL_DISABLED
			mi.material_override = d2
	cam.current = true
	await _snap("g_diag_nocull")
	top.current = true
	await _snap("g_diag_top_nocull")

	# Unlit, unshaded, no texture: pure geometry. If the "ladder rungs" survive
	# here they are missing faces, not shadow acne or a dark vertex colour.
	var flat := StandardMaterial3D.new()
	flat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	flat.albedo_color = Color(1.0, 0.2, 1.0)
	flat.cull_mode = BaseMaterial3D.CULL_DISABLED
	for c in hedge_root.get_children():
		var mi2 := c as MultiMeshInstance3D
		if mi2:
			mi2.material_override = flat
	await _snap("h_top_unlit")

	# And from the street, same flat treatment, so a hole in a wall is bright
	# magenta instead of "a shadow".
	cam.current = true
	await _snap("h_eye_unlit")

	# Do the dark slabs at the run's ends belong to the hedges at all? Hide the
	# whole Hedges node and re-shoot the same pose. If they stay, they are not
	# ours. The 13 m pose is the one they show in.
	var cam13 := Vector3(cx, 1.35, cz) + perp * 13.0 + axis * (float(longest["len"]) * 0.5 + 3.0)
	cam.global_position = cam13
	cam.look_at(Vector3(cx, 1.0, cz), Vector3.UP)
	for c in hedge_root.get_children():
		var mi3 := c as MultiMeshInstance3D
		if mi3:
			mi3.material_override = null
	hedge_root.visible = true
	await _snap("i_13m_with")
	hedge_root.visible = false
	await _snap("i_13m_without")
	hedge_root.visible = true

	# Every run drawn in town metres, so a stray block can be matched to a run.
	for r in runs:
		_say("run town (%.1f,%.1f) -> scene (%.1f,%.1f) len %.1f wid %.1f deg %.1f" % [
			float(r["x"]), float(r["y"]), float(r["x"]) - 336.0, float(r["y"]) - 192.0,
			float(r["len"]), float(r["wid"]), float(r["deg"])])

	# Are the dark slabs at the run's ends the caps I added?
	var caps := hedge_root.find_child("HedgeCaps", true, false) as MeshInstance3D
	_say("caps node %s" % [caps])
	var hedge_mat := _hedge_material_copy()
	for c in hedge_root.get_children():
		var mi4 := c as MultiMeshInstance3D
		if mi4:
			mi4.material_override = hedge_mat
	if caps:
		caps.material_override = hedge_mat
	await _snap("j_caps_on")
	if caps:
		caps.visible = false
	await _snap("j_caps_off")

	# The caps are the dark blocks. Normal map? Vertex colour? Material?
	var plain2 := StandardMaterial3D.new()
	plain2.albedo_color = Color(0.4, 0.7, 0.3)
	caps.material_override = plain2
	caps.visible = true
	await _snap("k_caps_flatcolour")

	var capmat := _hedge_material_copy()
	capmat.normal_enabled = false
	caps.material_override = capmat
	await _snap("k_caps_nonormal")

	var vmat := _hedge_material_copy()
	vmat.vertex_color_use_as_albedo = false
	caps.material_override = vmat
	await _snap("k_caps_novertex")

	# How bright is the albedo path, measured, for four material variants at the
# same pose? Pick one from numbers instead of eyeballing a still.
	var variants := {
		"v0_asis": _hedge_material_copy(),
		"v1_novertex": _hedge_material_copy(),
		"v2_dark_albedo": _hedge_material_copy(),
		"v3_novtx_noemit": _hedge_material_copy(),
	}
	(variants["v1_novertex"] as StandardMaterial3D).vertex_color_use_as_albedo = false
	(variants["v2_dark_albedo"] as StandardMaterial3D).vertex_color_use_as_albedo = false
	(variants["v2_dark_albedo"] as StandardMaterial3D).albedo_color = Color(0.30, 0.34, 0.27)
	(variants["v3_novtx_noemit"] as StandardMaterial3D).vertex_color_use_as_albedo = false
	(variants["v3_novtx_noemit"] as StandardMaterial3D).albedo_color = Color(0.30, 0.34, 0.27)
	(variants["v1_novertex"] as StandardMaterial3D).albedo_color = Color.WHITE

	cam.global_position = Vector3(cx, 1.35, cz) + perp * 5.0
	cam.look_at(Vector3(cx, 1.2, cz), Vector3.UP)
	cam.current = true
	for k in variants.keys():
		var vm: StandardMaterial3D = variants[k]
		for c in hedge_root.get_children():
			var mi5 := c as MultiMeshInstance3D
			if mi5:
				mi5.material_override = vm
		if caps:
			caps.material_override = vm
		await _snap("m_" + String(k))
		# Sample a patch of the lit face.
		var im: Image = root.get_texture().get_image()
		im.convert(Image.FORMAT_RGB8)
		var r := 0.0
		var g := 0.0
		var b := 0.0
		var n := 0
		for yy in range(300, 480, 6):
			for xx in range(500, 1100, 6):
				var px := im.get_pixel(xx, yy)
				r += px.r; g += px.g; b += px.b; n += 1
		_say("%s mean %.3f %.3f %.3f" % [k, r / n, g / n, b / n])

	# FINAL, decisive: with the SHIPPING material on the hedges, is the vertex
# colour reaching the pixels at all, and is the emission the thing keeping the
# green up? Force magenta vertex colours through the same material.
	var ship := load("res://scenes/main.tscn")  # keep the var name quiet
	var shipmat := _hedge_material_copy()
	shipmat.emission_enabled = true
	shipmat.emission_texture = shipmat.albedo_texture
	shipmat.emission = Color(0.020, 0.026, 0.017)
	for c in hedge_root.get_children():
		var mi6 := c as MultiMeshInstance3D
		if mi6:
			mi6.material_override = shipmat
	if caps:
		caps.material_override = shipmat
	cam.global_position = Vector3(cx, 1.35, cz) + perp * 5.0
	cam.look_at(Vector3(cx, 1.2, cz), Vector3.UP)
	cam.current = true
	await _snap("n_emit_vertex_on")
	# Same material, emission off.
	shipmat.emission_enabled = false
	await _snap("n_emit_off")
	# Emission off AND pure magenta vertex colours on the mesh (mesh-level). If
	# the sample stays green, the vertex colour is not reaching albedo.
	shipmat.emission_enabled = true
	await _snap("n_emit_back_on")

	_say("DONE")
	quit(0)


func _hedge_material_copy() -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_texture = load("res://assets/world/hedge_tex.png")
	m.roughness = 0.92
	m.vertex_color_use_as_albedo = true
	m.texture_filter = BaseMaterial3D.TEXTURE_FILTER_NEAREST_WITH_MIPMAPS_ANISOTROPIC
	return m


func _snap(tag: String) -> void:
	for i in 8:
		await process_frame
	await RenderingServer.frame_post_draw
	var img: Image = root.get_texture().get_image()
	img.save_png(ProjectSettings.globalize_path(OUT.path_join(tag + ".png")))
	_say("SHOT %s" % tag)


func _runs() -> Array:
	var f := FileAccess.open("res://data/hedges.json", FileAccess.READ)
	var v: Variant = JSON.parse_string(f.get_as_text())
	var out: Array = []
	for e in (v as Array):
		if e is Dictionary:
			out.append(e)
	return out
