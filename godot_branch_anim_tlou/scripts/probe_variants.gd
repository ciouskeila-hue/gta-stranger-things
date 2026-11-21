extends SceneTree
## Can one MultiMesh instance carry its own albedo tint?
##
## The placer gets colour variation by splitting each model into (model, variant)
## draw-call groups, and its budget for that collapses to 1 once the folder holds
## more than ~12 material surfaces — which the town now does (199 measured). The
## alternative is one group per model with a per-instance colour, which only works
## if the engine actually delivers MultiMesh instance colours to the albedo. That
## is StandardMaterial3D.vertex_color_use_as_albedo, and it is OFF by default, so
## this renders the same three instances twice — flag off, then flag on — and
## reports the wall pixel of each, so the answer is a number.

const OUT_OFF := "res://shots/probe_vmm_off.png"
const OUT_ON := "res://shots/probe_vmm_on.png"


func _render(tint_on: bool, out_path: String) -> Array:
	var vp := SubViewport.new()
	vp.size = Vector2i(360, 200)
	vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	vp.own_world_3d = true
	get_root().add_child(vp)

	var we := WorldEnvironment.new()
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color(0.02, 0.02, 0.03)
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(1, 1, 1)
	env.ambient_light_energy = 1.0
	we.environment = env
	vp.add_child(we)

	var cam := Camera3D.new()
	cam.fov = 45.0
	vp.add_child(cam)
	cam.look_at_from_position(Vector3(0, 2.4, 11.0), Vector3(0, 1.6, 0), Vector3.UP)

	var ps: PackedScene = load("res://assets/buildings/house_small_gable.glb") as PackedScene
	var inst: Node = ps.instantiate()
	var parts: Array[MeshInstance3D] = []
	if inst is MeshInstance3D:
		parts.append(inst as MeshInstance3D)
	for c in inst.find_children("*", "MeshInstance3D", true, false):
		parts.append(c as MeshInstance3D)

	var merged := ArrayMesh.new()
	for p in parts:
		var src: Mesh = p.mesh
		if src == null:
			continue
		for s in src.get_surface_count():
			var arr: Array = src.surface_get_arrays(s)
			merged.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arr)
			var mat: Material = src.surface_get_material(s)
			if mat != null:
				merged.surface_set_material(merged.get_surface_count() - 1, mat)
	inst.free()

	for s in merged.get_surface_count():
		var bm: BaseMaterial3D = merged.surface_get_material(s) as BaseMaterial3D
		if bm == null:
			continue
		var dup: BaseMaterial3D = bm.duplicate() as BaseMaterial3D
		dup.vertex_color_use_as_albedo = tint_on
		merged.surface_set_material(s, dup)

	var mm := MultiMesh.new()
	mm.transform_format = MultiMesh.TRANSFORM_3D
	mm.use_colors = true
	mm.mesh = merged
	mm.instance_count = 3
	var tints: Array[Color] = [
		Color(1.0, 1.0, 1.0),
		Color(1.0, 0.45, 0.30),
		Color(0.35, 0.70, 1.0),
	]
	for i in 3:
		# 0.55 scale: the house is 11 m wide, so three of them sit 7 m apart.
		mm.set_instance_transform(i, Transform3D(
			Basis.IDENTITY.scaled(Vector3(0.55, 0.55, 0.55)),
			Vector3((i - 1) * 7.4, 0.0, 0.0)))
		mm.set_instance_color(i, tints[i])

	var mmi := MultiMeshInstance3D.new()
	mmi.multimesh = mm
	vp.add_child(mmi)

	for i in 40:
		await process_frame
	await RenderingServer.frame_post_draw
	var img: Image = vp.get_texture().get_image()
	img.save_png(ProjectSettings.globalize_path(out_path))

	var samples: Array = []
	for i in 3:
		# Wall band: the instance centre column, just above ground level.
		var x: int = int(180 + (i - 1) * 74)
		var c := img.get_pixel(x, 128)
		samples.append(c)
		print("  tint_on=%-5s instance %d  input %s  pixel rgb (%.0f, %.0f, %.0f)" % [
			str(tint_on), i, str(tints[i]), c.r * 255.0, c.g * 255.0, c.b * 255.0])
	vp.queue_free()
	return samples


func _initialize() -> void:
	var off: Array = await _render(false, OUT_OFF)
	var on: Array = await _render(true, OUT_ON)
	print("")
	print("vertex_color_use_as_albedo OFF -> %d distinct wall colours" % _distinct(off))
	print("vertex_color_use_as_albedo ON  -> %d distinct wall colours" % _distinct(on))
	print("DONE")
	quit(0)


func _distinct(samples: Array) -> int:
	var seen: Array[String] = []
	for s in samples:
		var c: Color = s
		var key := "%d,%d,%d" % [int(c.r * 255.0), int(c.g * 255.0), int(c.b * 255.0)]
		if not seen.has(key):
			seen.append(key)
	return seen.size()