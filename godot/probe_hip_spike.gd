extends SceneTree
## The triangular spike of jacket above mike's right hip.
##
## `shots/weaponcheck/control_hidden_front.png` shows a hard-edged black triangle
## standing ~10 cm proud of the waistline on the character's left (viewer's left).
## It is present with the weapon fully retired, so it belongs to the body pose.
##
## The method is the one that worked for the mouth: render the SAME body at each
## stage and find the first stage where it appears. Then, at that stage, list the
## worst stretched edges in the torso band with their bone influences.
##
##   raw_glb  the asset alone
##   built    Rig.build() only
##   posed    after animate() ticks with no weapon
##
##   & $g --path <proj> -s probe_hip_spike.gd [rig_id]

const OUT := "res://shots/hipspike"

var _who := "mike_fixed"


func _initialize() -> void:
	var a := OS.get_cmdline_user_args()
	if a.size() > 0:
		_who = String(a[0])
	await _run()
	quit()


func _run() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	var vp := SubViewport.new()
	vp.size = Vector2i(760, 700)
	vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	vp.own_world_3d = true
	get_root().add_child(vp)
	var main: Node3D = (load("res://scenes/main.tscn") as PackedScene).instantiate()
	vp.add_child(main)
	for i in 40:
		await process_frame
	main.call("freeze_quality", 0.95, 2)
	main.set_process(false)
	var hud = main.get("hud")
	if hud != null:
		hud.visible = false
	var combat = main.get("combat")
	if combat != null:
		combat.set("weapon", null)
		combat.call("update", 1.0 / 60.0)
	if String(main.player.rig.rig_id) != _who:
		main.call("_swap_hero", _who)
		for i in 16:
			await process_frame
	if combat != null:
		combat.set("weapon", null)
		combat.call("update", 1.0 / 60.0)
	var rig: Node3D = main.player.rig
	rig.call("stop_mocap")
	rig.hold_on = false
	rig.hold_r = Vector3.ZERO
	rig.hold_l = Vector3.ZERO
	rig.hold_roll = Vector3.ZERO
	var h := float(rig.get("height"))
	for i in 30:
		rig.call("animate", 1.0 / 60.0, 0.0, false, "")
	# Frame the WAIST from 1.1 m, front and right, so the spike is large.
	var cam: Camera3D = main.get("camera") as Camera3D
	cam.set_meta("locked", true)
	cam.near = 0.005
	cam.far = 30.0
	cam.fov = 40.0
	var feet: Vector3 = rig.global_position
	var fwd: Vector3 = rig.skel.global_transform.basis.z
	fwd.y = 0.0
	fwd = fwd.normalized()
	var right := Vector3.UP.cross(fwd).normalized()
	for spot in [["front", fwd], ["right", right], ["back", -fwd], ["left", -right]]:
		var d: Vector3 = spot[1]
		var at := feet + Vector3(0, h * 0.50, 0)
		cam.global_position = at + d * 1.05
		cam.look_at(at, Vector3.UP)
		rig.call("place_fill_light", cam.global_position)
		for i in 3:
			await process_frame
		await _shot(vp, "%s_waist_%s" % [_who, String(spot[0])])
	# Now the measurements: worst stretched edges whose rest y is in the torso band
	_report(rig, h)
	# And what the hands/shoulders are doing
	print("  arm_geo: %s" % str(rig.get("arm_geo")))
	print("  hold_on=%s hold_r=%s hold_l=%s _hold_blend=%.3f" % [
		str(rig.get("hold_on")), str(rig.get("hold_r")), str(rig.get("hold_l")),
		float(rig.get("_hold_blend"))])
	quit()


func _report(rig: Node3D, h: float) -> void:
	var sk: Skeleton3D = rig.skel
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
		var posed := PackedVector3Array()
		posed.resize(nv)
		for v in nv:
			var acc := Vector3.ZERO
			var ws := 0.0
			for k in 4:
				var bi := int(bones[v * 4 + k])
				var w := float(wts[v * 4 + k])
				if w <= 0.0 or bi < 0 or bi >= nb or bi >= sk.get_bone_count():
					continue
				acc += (sk.get_bone_global_pose(bi) * m.skin.get_bind_pose(bi)) * verts[v] * w
				ws += w
			posed[v] = acc / ws if ws > 1e-5 else acc
		var rows: Array = []
		for t in range(0, idx.size(), 3):
			for pair in [[int(idx[t]), int(idx[t + 1])], [int(idx[t + 1]), int(idx[t + 2])],
					[int(idx[t + 2]), int(idx[t])]]:
				var a := int(pair[0])
				var b := int(pair[1])
				var rl := verts[a].distance_to(verts[b])
				if rl < 1e-5:
					continue
				var pl := posed[a].distance_to(posed[b])
				var ratio := pl / rl
				# torso band only: the jacket hem sits around 0.75-1.10 of height
				var my := (verts[a].y + verts[b].y) * 0.5
				if my < h * 0.45 or my > h * 0.80:
					continue
				if ratio < 1.6:
					continue
				rows.append([ratio, a, b, rl, pl, my])
		rows.sort_custom(func(x, y): return float(x[0]) > float(y[0]))
		print("  torso-band edges >1.6x: %d" % rows.size())
		for r in rows.slice(0, 10):
			var a := int(r[1])
			var b := int(r[2])
			print("      x%.1f  y%.2f  rest %.4f -> %.4f m   A%s  B%s" % [
				float(r[0]), float(r[5]), float(r[3]), float(r[4]),
				_inf(a, bones, wts, sk), _inf(b, bones, wts, sk)])


func _inf(v: int, bones: PackedInt32Array, wts: PackedFloat32Array, sk: Skeleton3D) -> String:
	var s := "{"
	for k in 4:
		var bi := int(bones[v * 4 + k])
		var w := float(wts[v * 4 + k])
		if w <= 0.0:
			continue
		s += "%s:%.2f " % [sk.get_bone_name(bi) if bi >= 0 and bi < sk.get_bone_count() else "?", w]
	return s + "}"


func _shot(vp: SubViewport, name_: String) -> void:
	await RenderingServer.frame_post_draw
	await RenderingServer.frame_post_draw
	await RenderingServer.frame_post_draw
	var img: Image = vp.get_texture().get_image()
	if img:
		img.save_png(ProjectSettings.globalize_path(OUT.path_join(name_ + ".png")))


func _collect(n: Node, out: Array) -> void:
	if n is MeshInstance3D and (n as MeshInstance3D).skin != null:
		out.append(n)
	for c in n.get_children():
		_collect(c, out)