extends SceneTree
## The decisive experiment for the character deformation.
##
## Two independent defects are visible in the renders and they have to be fixed in
## this order:
##   (1) `mike_fixed.glb` was built by `tools/fix_mike_rig2.py`, which scales every
##       joint translation by 4/3 and recomputes the inverse bind matrices. The
##       bind maths is right (the rest render is exact) but the JOINTS end up off
##       their flesh: the shoulder moves to y=1.363 on a body that is 1.450 tall,
##       i.e. 94% of the height, and x=-0.467 on a mesh 0.242 wide. Every vertex
##       weighted to it swings around a pivot 0.52 m from where its flesh is.
##   (2) The weight FIELD is wrong in the source asset. With no rig code at all,
##       rotating `upperarm_r` 60 degrees lifts the jeans off the legs. `head`
##       carries weight on 8404 of 11610 vertices and `upperarm_r` on 2375
##       spanning y 0.61-1.43, so a single arm bone drags the thighs.
##
## So: render each asset with only (1) fixed, then with both fixed, and compare.
## The rebuild is a full replacement — distance to each bone's rest segment,
## inverse-power falloff, top four, normalised — because a repair that only edits
## a SUBSET leaves a hard edge at the boundary and was measured worse than nothing.
##
##   & $g --path <proj> -s probe_weight_rebuild.gd mike_real|mike_fixed  [rebuild]

const MODELS := {
	"mike_fixed": "res://assets/people/mike_fixed.glb",
	"mike_real": "res://assets/people/mike_real.glb",
	"hopper": "res://assets/people/eric.glb",
}
const OUT := "res://shots/rebuild"

## Falloff exponent. 4 is the usual automatic-skinning choice: it makes the two
## bones flanking a joint both matter, and makes a bone 2x further away count 1/16
## as much, so a wrist cannot own a hip.
const FALL_POW := 4.0
const KEEP := 4


func _initialize() -> void:
	await _run()
	quit()


func _run() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	var args := OS.get_cmdline_user_args()
	var who := "mike_real" if args.size() < 1 else String(args[0])
	var rebuild := args.size() >= 2 and String(args[1]) == "rebuild"
	var vp := SubViewport.new()
	vp.size = Vector2i(420, 640)
	vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	vp.own_world_3d = true
	get_root().add_child(vp)
	var we := WorldEnvironment.new()
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color(0.30, 0.34, 0.38)
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(0.85, 0.85, 0.85)
	env.ambient_light_energy = 0.7
	we.environment = env
	vp.add_child(we)
	var sun := DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-40, 35, 0)
	sun.light_energy = 1.5
	vp.add_child(sun)
	var cam := Camera3D.new()
	vp.add_child(cam)
	cam.fov = 38.0
	cam.near = 0.02
	var inst: Node3D = (load(String(MODELS[who])) as PackedScene).instantiate()
	vp.add_child(inst)
	for i in 6:
		await process_frame
	var sk := _skel(inst)
	var mi := _mesh(inst)
	sk.reset_bone_poses()
	var tag := "%s_%s" % [who, "rebuild" if rebuild else "asset"]
	if rebuild:
		var stats := _rebuild_weights(sk, mi, who)
		print("  rebuild: %s" % stats)
	for i in 2:
		await process_frame
	var mid := Vector3(0, 0.80, 0)
	cam.global_position = mid + Vector3(0, 0.12, 2.4)
	cam.look_at(mid, Vector3.UP)
	await _shot(vp, "%s_rest" % tag)
	for deg in [30, 60, 90]:
		for side in ["l", "r"]:
			var ua := _find(sk, "upperarm", side)
			if ua < 0:
				continue
			sk.set_bone_pose_rotation(ua,
				Quaternion(Vector3(0, 0, 1), deg_to_rad(float(deg))) \
				* sk.get_bone_pose_rotation(ua))
		for i in 2:
			await process_frame
		await _shot(vp, "%s_arm%d" % [tag, deg])
	quit()


## Replace the whole weight field. Every vertex gets the KEEP nearest bones by
## distance to their rest segment, inverse-power weighted, normalised, then a few
## Laplacian passes over the field so neighbouring vertices agree — which is what
## stops a sleeve vertex jumping to the wrist while the shirt next to it stays.
func _rebuild_weights(sk: Skeleton3D, mi: MeshInstance3D, who: String) -> String:
	var arr: Array = mi.mesh.surface_get_arrays(0)
	var verts: PackedVector3Array = arr[Mesh.ARRAY_VERTEX]
	var nv := verts.size()
	var nb := mi.skin.get_bind_count()
	var seg_a := PackedVector3Array()
	var seg_b := PackedVector3Array()
	seg_a.resize(nb)
	seg_b.resize(nb)
	var names: Array = []
	for b in nb:
		var nm := String(mi.skin.get_bind_name(b))
		names.append(nm)
		var si := sk.find_bone(nm)
		var a := Vector3.ZERO
		if si >= 0:
			a = sk.get_bone_global_rest(si).origin
		else:
			a = mi.skin.get_bind_pose(b).affine_inverse().origin
		var e := a
		if si >= 0:
			for c in sk.get_bone_count():
				if sk.get_bone_parent(c) == si:
					var d := sk.get_bone_global_rest(c).origin - a
					if d.length() > 1e-4:
						e = sk.get_bone_global_rest(c).origin
					break
		if e.distance_to(a) < 1e-4:
			e = a + Vector3(0, -0.07, 0)
		seg_a[b] = a
		seg_b[b] = e
	# Facial binds are kept untouched: a distance rule cannot know that the lower
	# lip belongs to the jaw rather than the neck, and on the scans the mouth is
	# the one place the authored field is right.
	var face_locked := PackedByteArray()
	face_locked.resize(nv)
	var face_bones := ["jaw", "mouth_l", "mouth_r", "eye_l", "eye_r", "eyelid_l",
		"eyelid_r", "jaw_end"]
	var old_bones: PackedInt32Array = arr[Mesh.ARRAY_BONES]
	var old_w: PackedFloat32Array = arr[Mesh.ARRAY_WEIGHTS]
	for v in nv:
		for k in 4:
			var o := v * 4 + k
			if o >= old_bones.size() or float(old_w[o]) < 0.05:
				continue
			var bi := int(old_bones[o])
			if bi >= 0 and bi < nb and face_bones.has(String(names[bi])):
				face_locked[v] = 1
				break
	var field := PackedFloat32Array()
	field.resize(nv * nb)
	var best := PackedInt32Array()
	best.resize(nv * KEEP)
	for v in nv:
		if face_locked[v] == 1:
			for k in 4:
				var o := v * 4 + k
				if o >= old_bones.size():
					break
				var bi := int(old_bones[o])
				if bi >= 0 and bi < nb:
					field[v * nb + bi] = float(old_w[o])
			for k in KEEP:
				best[v * KEEP + k] = -1
			continue
		var ds: Array = []
		for b in nb:
			ds.append(_seg(verts[v], seg_a[b], seg_b[b]))
		var order: Array = []
		for b in nb:
			order.append(b)
		order.sort_custom(func(x, y): return float(ds[x]) < float(ds[y]))
		var tot := 0.0
		for k in KEEP:
			var b := int(order[k])
			best[v * KEEP + k] = b
			var d := maxf(float(ds[b]), 0.004)
			var w := pow(1.0 / d, FALL_POW)
			field[v * nb + b] = w
			tot += w
		if tot > 0.0:
			for k in KEEP:
				var b := int(best[v * KEEP + k])
				field[v * nb + b] /= tot
	# Neighbour list from the index buffer.
	var idx: PackedInt32Array = arr[Mesh.ARRAY_INDEX]
	var adj: Array = []
	adj.resize(nv)
	for v in nv:
		adj[v] = PackedInt32Array()
	for t in range(0, idx.size(), 3):
		var a := int(idx[t])
		var b := int(idx[t + 1])
		var c := int(idx[t + 2])
		_connect(adj, a, b)
		_connect(adj, a, c)
		_connect(adj, b, c)
	for pass_i in 3:
		var tmp := field.duplicate()
		for v in nv:
			if face_locked[v] == 1:
				continue
			var nbrs: PackedInt32Array = adj[v]
			if nbrs.size() == 0:
				continue
			var acc := PackedFloat32Array()
			acc.resize(nb)
			for u in nbrs:
				for b in KEEP:
					var bi := int(best[u * KEEP + b])
					if bi >= 0:
						acc[bi] += field[u * nb + bi]
			var inv := 1.0 / float(nbrs.size() + 1)
			for b in nb:
				if field[v * nb + b] > 0.0:
					tmp[v * nb + b] = (field[v * nb + b] + acc[b]) * inv
				elif acc[b] > 0.05:
					tmp[v * nb + b] = acc[b] * inv
		field = tmp
	# Extract the top KEEP per vertex again and renormalise.
	var out_b := PackedInt32Array()
	var out_w := PackedFloat32Array()
	out_b.resize(nv * 4)
	out_w.resize(nv * 4)
	for v in nv:
		var cand: Array = []
		for b in nb:
			var w := field[v * nb + b]
			if w > 0.001:
				cand.append([w, b])
		cand.sort_custom(func(x, y): return float(x[0]) > float(y[0]))
		var tot := 0.0
		for k in mini(KEEP, cand.size()):
			tot += float((cand[k] as Array)[0])
		for k in 4:
			if k < cand.size() and tot > 0.0:
				out_b[v * 4 + k] = int((cand[k] as Array)[1])
				out_w[v * 4 + k] = float((cand[k] as Array)[0]) / tot
			else:
				out_b[v * 4 + k] = int((cand[0] as Array)[1]) if cand.size() > 0 else 0
				out_w[v * 4 + k] = 0.0
		if cand.size() > 0:
			out_b[v * 4] = int((cand[0] as Array)[1])
			var s := 0.0
			for k in 4:
				s += out_w[v * 4 + k]
			if s < 1e-5:
				out_w[v * 4] = 1.0
			else:
				for k in 4:
					out_w[v * 4 + k] /= s
	arr[Mesh.ARRAY_BONES] = out_b
	arr[Mesh.ARRAY_WEIGHTS] = out_w
	var out := ArrayMesh.new()
	out.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arr)
	for si in mi.mesh.get_surface_count():
		out.surface_set_material(si, mi.mesh.surface_get_material(si))
	mi.mesh = out
	var locked := 0
	for v in nv:
		if face_locked[v] == 1:
			locked += 1
	return "%d verts, %d face-locked" % [nv, locked]


func _connect(adj: Array, a: int, b: int) -> void:
	if a < 0 or b < 0 or a >= adj.size() or b >= adj.size():
		return
	var la: PackedInt32Array = adj[a]
	if not la.has(b):
		la.append(b)
		adj[a] = la


func _seg(p: Vector3, a: Vector3, b: Vector3) -> float:
	var ab := b - a
	var l2 := ab.length_squared()
	if l2 < 1e-9:
		return p.distance_to(a)
	var t := clampf((p - a).dot(ab) / l2, 0.0, 1.0)
	return p.distance_to(a + ab * t)


func _find(sk: Skeleton3D, needle: String, side: String) -> int:
	for b in sk.get_bone_count():
		var n := String(sk.get_bone_name(b)).to_lower()
		if not n.contains(needle):
			continue
		if side == "l" and (n.ends_with("_l") or n.contains("left")):
			return b
		if side == "r" and (n.ends_with("_r") or n.contains("right")):
			return b
	return -1


func _shot(vp: SubViewport, name_: String) -> void:
	await RenderingServer.frame_post_draw
	await RenderingServer.frame_post_draw
	await RenderingServer.frame_post_draw
	var img: Image = vp.get_texture().get_image()
	if img:
		img.save_png(ProjectSettings.globalize_path(OUT.path_join(name_ + ".png")))


func _skel(n: Node) -> Skeleton3D:
	if n is Skeleton3D:
		return n
	for c in n.get_children():
		var r := _skel(c)
		if r:
			return r
	return null


func _mesh(n: Node) -> MeshInstance3D:
	if n is MeshInstance3D and n.skin != null:
		return n
	for c in n.get_children():
		var r := _mesh(c)
		if r:
			return r
	return null