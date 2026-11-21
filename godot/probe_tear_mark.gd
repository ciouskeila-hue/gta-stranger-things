extends SceneTree
## Paint the torn edges red, in the real pose, and shoot the same frame.
##
## `probe_edge_stretch.gd` found 56 edges stretched past 2x on mike, nearly all at
## rest y around 0.10-0.17 — the shin and ankle — and nothing above the hip. The
## render in `shots/_zoom/legs_zoom.png` shows the white slits on the shins, so the
## two agree. What is still unknown is WHICH side of each slit moves: a slit can be
## the leg folding at the knee, or a single facet being flung away.
##
## This replaces the material of the skinned mesh with an unshaded one that colours
## every vertex by its distance from the nearest stretched edge — red on the tear,
## grey elsewhere — so the tear and the geometry it belongs to appear in the SAME
## image and cannot be mismatched.
##
##   & $g --path <proj> -s probe_tear_mark.gd [rig_id] [frames]

const OUT := "res://shots/tearmark"

var _who := "mike_fixed"
var _frames := 30


func _initialize() -> void:
	var a := OS.get_cmdline_user_args()
	if a.size() > 0:
		_who = String(a[0])
	if a.size() > 1:
		_frames = int(String(a[1]))
	await _run()
	quit()


func _run() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	var vp := SubViewport.new()
	vp.size = Vector2i(560, 720)
	vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	vp.own_world_3d = true
	get_root().add_child(vp)
	var main: Node3D = (load("res://scenes/main.tscn") as PackedScene).instantiate()
	vp.add_child(main)
	for i in 40:
		await process_frame
	main.call("freeze_quality", 0.5, 2)
	main.set_process(false)
	var hud = main.get("hud")
	if hud != null:
		hud.visible = false
	var combat = main.get("combat")
	if combat != null:
		combat.set("weapon", null)
	if String(main.player.rig.rig_id) != _who:
		main.call("_swap_hero", _who)
		for i in 16:
			await process_frame
	if combat != null:
		combat.set("weapon", null)
	var rig: Node3D = main.player.rig
	for i in _frames:
		rig.call("animate", 1.0 / 60.0, 0.0, false, "")
	var sk: Skeleton3D = rig.get("skel") as Skeleton3D
	var meshes: Array = []
	_collect(rig, meshes)
	for mi in meshes:
		var m: MeshInstance3D = mi
		if m.mesh == null or m.skin == null:
			continue
		var arr: Array = m.mesh.surface_get_arrays(0)
		var verts: PackedVector3Array = arr[Mesh.ARRAY_VERTEX]
		var idx: PackedInt32Array = arr[Mesh.ARRAY_INDEX]
		var bones: PackedInt32Array = arr[Mesh.ARRAY_BONES]
		var wts: PackedFloat32Array = arr[Mesh.ARRAY_WEIGHTS]
		var nv := verts.size()
		var nb := m.skin.get_bind_count()
		var binds: Array = []
		for b in nb:
			binds.append(m.skin.get_bind_pose(b))
		var posed := PackedVector3Array()
		posed.resize(nv)
		for v in nv:
			var acc := Vector3.ZERO
			var wsum := 0.0
			for k in 4:
				var bi := int(bones[v * 4 + k])
				var w := float(wts[v * 4 + k])
				if w <= 0.0 or bi < 0 or bi >= binds.size() or bi >= sk.get_bone_count():
					continue
				acc += (sk.get_bone_global_pose(bi) * (binds[bi] as Transform3D)) * verts[v] * w
				wsum += w
			if wsum > 1e-5:
				acc /= wsum
			posed[v] = acc
		var mark := PackedFloat32Array()
		mark.resize(nv)
		var tears := 0
		for t in range(0, idx.size(), 3):
			for pair in [[int(idx[t]), int(idx[t + 1])], [int(idx[t + 1]), int(idx[t + 2])],
					[int(idx[t + 2]), int(idx[t])]]:
				var a2 := int(pair[0])
				var b2 := int(pair[1])
				var rl := verts[a2].distance_to(verts[b2])
				if rl < 1e-5:
					continue
				var ratio := posed[a2].distance_to(posed[b2]) / rl
				if ratio < 2.0:
					continue
				tears += 1
				mark[a2] = 1.0
				mark[b2] = 1.0
		print("  marking %d torn edges on %d verts" % [tears, nv])
		# colour: red where marked, else a mid grey, as an unshaded material
		var cols := PackedColorArray()
		cols.resize(nv)
		for v in nv:
			cols[v] = Color(1, 0.1, 0.1) if mark[v] > 0.5 else Color(0.55, 0.58, 0.62)
		var mat := StandardMaterial3D.new()
		mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		mat.vertex_color_use_as_albedo = true
		mat.cull_mode = BaseMaterial3D.CULL_DISABLED
		arr[Mesh.ARRAY_COLOR] = cols
		var nm := ArrayMesh.new()
		nm.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arr)
		nm.surface_set_material(0, mat)
		m.mesh = nm
	var cam: Camera3D = main.get("camera") as Camera3D
	cam.set_meta("locked", true)
	cam.near = 0.01
	cam.fov = 42.0
	var feet: Vector3 = rig.global_position
	var fwd: Vector3 = rig.skel.global_transform.basis.z
	fwd.y = 0.0
	fwd = fwd.normalized()
	# shins
	cam.global_position = feet + fwd * 1.2 + Vector3(0, 0.30, 0)
	cam.look_at(feet + Vector3(0, 0.26, 0), Vector3.UP)
	await _shot(vp, "%s_shins" % _who)
	cam.global_position = feet + fwd * 2.5 + Vector3(0, 1.0, 0)
	cam.look_at(feet + Vector3(0, 0.9, 0), Vector3.UP)
	await _shot(vp, "%s_full" % _who)
	quit()


func _collect(n: Node, out: Array) -> void:
	if n is MeshInstance3D and (n as MeshInstance3D).skin != null:
		out.append(n)
	for c in n.get_children():
		_collect(c, out)


func _shot(vp: SubViewport, name_: String) -> void:
	await RenderingServer.frame_post_draw
	await RenderingServer.frame_post_draw
	await RenderingServer.frame_post_draw
	var img: Image = vp.get_texture().get_image()
	if img:
		img.save_png(ProjectSettings.globalize_path(OUT.path_join(name_ + ".png")))