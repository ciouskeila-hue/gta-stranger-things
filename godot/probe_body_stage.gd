extends SceneTree
## The big flat SAIL on mike's right side: whose is it?
##
## `shots/weaponcheck/hero_1p5_front.png` shows a sheet of black jacket and dark
## denim stretched from the right shoulder down past the knee, like a flag. It is
## present with the weapon nulled and with the weapon hidden, so it is not the gun.
## This renders the same body at each stage of the load path, full figure, and
## prints the worst stretched edges at each stage:
##
##   raw      the .glb alone, no rig code
##   built    after Rig.build(), nothing animated
##   rest     bones reset to rest
##   one      after ONE animate() tick at speed 0
##   walk     after 30 ticks at walking speed
##
## Between which two stages the sail appears names the owner.
##
##   & $g --path <proj> -s probe_body_stage.gd [rig_id]

const MODELS := {
	"mike": "res://assets/people/mike_fixed.glb",
	"hopper": "res://assets/people/eric.glb",
}
const OUT := "res://shots/bodystage"

var _who := "mike"


func _initialize() -> void:
	var a := OS.get_cmdline_user_args()
	if a.size() > 0:
		_who = String(a[0])
	await _run()
	quit()


func _run() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	var vp := SubViewport.new()
	vp.size = Vector2i(700, 900)
	vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	vp.own_world_3d = true
	get_root().add_child(vp)
	var we := WorldEnvironment.new()
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color(0.34, 0.38, 0.42)
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(1, 1, 1)
	env.ambient_light_energy = 1.3
	we.environment = env
	vp.add_child(we)
	var sun := DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-30, 25, 0)
	sun.light_energy = 1.4
	vp.add_child(sun)
	var cam := Camera3D.new()
	vp.add_child(cam)

	# --- raw -------------------------------------------------------------
	var raw: Node3D = (load(String(MODELS["mike" if _who == "mike_fixed" else _who]))
		as PackedScene).instantiate()
	vp.add_child(raw)
	for i in 8:
		await process_frame
	_frame_body(cam, raw, _who + "_raw")
	await _shot(vp, "%s_raw" % _who)
	raw.queue_free()
	for i in 3:
		await process_frame

	# --- built ------------------------------------------------------------
	var rig := Rig.new()
	vp.add_child(rig)
	rig.build(_who)
	for i in 6:
		await process_frame
	_frame_body(cam, rig, _who + "_built")
	_stretch(rig, "built")
	await _shot(vp, "%s_built" % _who)

	var sk: Skeleton3D = rig.get("skel") as Skeleton3D
	sk.clear_bones_global_pose_override()
	sk.reset_bone_poses()
	_stretch(rig, "rest")
	await _shot(vp, "%s_rest" % _who)

	rig.call("animate", 1.0 / 60.0, 0.0, false, "")
	_stretch(rig, "one tick")
	await _shot(vp, "%s_one" % _who)

	for i in 30:
		rig.call("animate", 1.0 / 60.0, 2.2, false, "")
	_stretch(rig, "walk")
	await _shot(vp, "%s_walk" % _who)
	quit()


func _frame_body(cam: Camera3D, n: Node3D, tag: String) -> void:
	var box := _bounds(n)
	var lo: Vector3 = box[0]
	var hi: Vector3 = box[1]
	var mid: Vector3 = (lo + hi) * 0.5
	var span: float = maxf((hi - lo).y, 0.5)
	cam.fov = 40.0
	cam.near = 0.01
	cam.far = 40.0
	var fwd := Vector3(0, 0, 1)
	if n is Rig and (n as Rig).skel != null:
		fwd = (n as Rig).skel.global_transform.basis.z
		fwd.y = 0.0
		fwd = fwd.normalized()
	var at := Vector3(mid.x, lo.y + span * 0.52, mid.z)
	cam.global_position = at + fwd * (span * 1.75)
	cam.look_at(at, Vector3.UP)


## Print the worst stretched edges and the bones that own them.
func _stretch(rig: Node3D, tag: String) -> void:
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
		var posed := PackedVector3Array()
		posed.resize(nv)
		var dom := PackedInt32Array()
		dom.resize(nv)
		for v in nv:
			var acc := Vector3.ZERO
			var ws := 0.0
			var d := -1
			var dw := 0.0
			for k in 4:
				var bi := int(bones[v * 4 + k])
				var w := float(wts[v * 4 + k])
				if w <= 0.0 or bi < 0 or bi >= nb or bi >= sk.get_bone_count():
					continue
				acc += (sk.get_bone_global_pose(bi) * m.skin.get_bind_pose(bi)) * verts[v] * w
				ws += w
				if w > dw:
					dw = w
					d = bi
			if ws > 1e-5:
				acc /= ws
			posed[v] = acc
			dom[v] = d
		var over := 0
		var rows: Array = []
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
				over += 1
				rows.append([ratio, a2, b2, rl])
		rows.sort_custom(func(x, y): return float(x[0]) > float(y[0]))
		print("  [%-8s] stretched>2x = %d" % [tag, over])
		for r in rows.slice(0, 8):
			var a2 := int(r[1])
			var b2 := int(r[2])
			print("        x%.1f  A y%.2f %-14s  B y%.2f %-14s  restlen %.4f" % [
				float(r[0]),
				verts[a2].y, sk.get_bone_name(dom[a2]) if dom[a2] >= 0 else "?",
				verts[b2].y, sk.get_bone_name(dom[b2]) if dom[b2] >= 0 else "?",
				float(r[3])])
		# WHICH BONE PAIRS carry the tears, and how many of them CROSS bones. A tear
		# between two vertices of the SAME bone means that bone's own skin is being
		# stretched, which a rotation cannot do — it means two different bind poses
		# are in play. A tear between DIFFERENT bones is a joint gap.
		var pairs := {}
		var cross := 0
		var same := 0
		for r in rows:
			var va := int(r[1])
			var vb := int(r[2])
			var na := sk.get_bone_name(dom[va]) if dom[va] >= 0 else "?"
			var nbb := sk.get_bone_name(dom[vb]) if dom[vb] >= 0 else "?"
			if na == nbb:
				same += 1
			else:
				cross += 1
			var key := na if na == nbb else (na + "|" + nbb)
			pairs[key] = int(pairs.get(key, 0)) + 1
		var keys := pairs.keys()
		keys.sort_custom(func(x, y): return int(pairs[x]) > int(pairs[y]))
		var part := ""
		for k in keys.slice(0, 8):
			part += "%s=%d " % [String(k), int(pairs[k])]
		print("        same-bone %d  cross-bone %d  |  top pairs: %s" % [same, cross, part])
		# The raw influences on the worst SAME-bone edge. A same-bone tear cannot
		# come from a rotation of that bone; it comes from the vertex's OTHER
		# influences pulling it away, so both endpoints' full 4 slots are printed.
		if rows.size() > 0:
			var r0: Array = rows[0]
			for vn in [int(r0[1]), int(r0[2])]:
				var s := ""
				for k in 4:
					var bi := int(bones[vn * 4 + k])
					var w := float(wts[vn * 4 + k])
					if w <= 0.0:
						continue
					s += "%s=%.3f " % [sk.get_bone_name(bi) if bi >= 0 and bi < sk.get_bone_count() else "?", w]
				print("          v%d rest(%.3f %.3f %.3f)  ->  %s" % [
					vn, verts[vn].x, verts[vn].y, verts[vn].z, s])


func _shot(vp: SubViewport, name_: String) -> void:
	await RenderingServer.frame_post_draw
	await RenderingServer.frame_post_draw
	await RenderingServer.frame_post_draw
	var img: Image = vp.get_texture().get_image()
	if img:
		img.save_png(ProjectSettings.globalize_path(OUT.path_join(name_ + ".png")))


func _bounds(n: Node) -> Array:
	var lo := Vector3(1e9, 1e9, 1e9)
	var hi := Vector3(-1e9, -1e9, -1e9)
	var any := false
	for mi in _all_meshes(n):
		var ab: AABB = mi.get_aabb()
		var g: Transform3D = mi.global_transform
		for i in 8:
			var p: Vector3 = g * ab.get_endpoint(i)
			lo = lo.min(p)
			hi = hi.max(p)
			any = true
	return [lo, hi] if any else [Vector3.ZERO, Vector3.ONE]


func _all_meshes(n: Node) -> Array:
	var out: Array = []
	if n is MeshInstance3D:
		out.append(n)
	for c in n.get_children():
		out.append_array(_all_meshes(c))
	return out


func _collect(n: Node, out: Array) -> void:
	if n is MeshInstance3D and (n as MeshInstance3D).skin != null:
		out.append(n)
	for c in n.get_children():
		_collect(c, out)