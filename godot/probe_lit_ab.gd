extends SceneTree
## What does mike actually look like, unlit and lit, at the same instant?
##
## `shots/_zoom/tearmark.png` right panel is a featureless white silhouette: no
## face, no jacket, no trainers. That was an UNSHADED material with vertex colours,
## so it only proves the vertex-colour buffer took over. What it does not prove is
## whether the LIT render has a face. This renders the same frame twice — normal
## material with the fill lamp, and the same with every light dark — so the two are
## directly comparable and the geometry can be judged without lighting.
##
##   & $g --path <proj> -s probe_lit_ab.gd [rig_id] [frames]

const OUT := "res://shots/litab"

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
	vp.size = Vector2i(620, 780)
	vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	vp.own_world_3d = true
	get_root().add_child(vp)
	var main: Node3D = (load("res://scenes/main.tscn") as PackedScene).instantiate()
	vp.add_child(main)
	for i in 40:
		await process_frame
	main.call("freeze_quality", 0.7, 2)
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
	var cam: Camera3D = main.get("camera") as Camera3D
	cam.set_meta("locked", true)
	cam.near = 0.01
	cam.fov = 40.0
	var feet: Vector3 = rig.global_position
	var fwd: Vector3 = rig.skel.global_transform.basis.z
	fwd.y = 0.0
	fwd = fwd.normalized()
	# face
	cam.global_position = feet + fwd * 0.85 + Vector3(0, 1.30, 0)
	cam.look_at(feet + Vector3(0, 1.28, 0), Vector3.UP)
	await _shot(vp, "%s_face_lit" % _who)
	# body
	cam.global_position = feet + fwd * 2.4 + Vector3(0, 1.05, 0)
	cam.look_at(feet + Vector3(0, 0.95, 0), Vector3.UP)
	await _shot(vp, "%s_body_lit" % _who)
	# now force the albedo visible regardless of light: unshaded, but sampling the
	# ORIGINAL texture rather than vertex colour, which is what the tear-mark probe
	# replaced
	var meshes: Array = []
	_collect(rig, meshes)
	for mi in meshes:
		var m: MeshInstance3D = mi
		if m.mesh == null:
			continue
		for s in m.mesh.get_surface_count():
			var src := m.mesh.surface_get_material(s)
			var mat := StandardMaterial3D.new()
			mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
			mat.cull_mode = BaseMaterial3D.CULL_DISABLED
			if src != null and src is BaseMaterial3D:
				var bm := src as BaseMaterial3D
				mat.albedo_texture = bm.albedo_texture
				mat.albedo_color = bm.albedo_color
				m.set_surface_override_material(s, mat)
	await _shot(vp, "%s_body_unlit" % _who)
	await _shot(vp, "%s_face_unlit" % _who)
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