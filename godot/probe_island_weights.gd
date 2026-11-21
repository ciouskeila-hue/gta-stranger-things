extends SceneTree
## Skin a shell-soup mesh without tearing it.
##
## `probe_islands.gd` found mike's mesh is 1082 disconnected shells (hopper has 31),
## with the largest patch only 156 of 11610 vertices. That is why every per-vertex
## scheme failed: two vertices on opposite sides of a patch boundary get
## different bones 鈥?because they ARE different surfaces 鈥?and the bone boundary
## drags one patch off the next, which renders as the flat black shards.
##
## The only assignment that cannot tear a patch is one that is CONSTANT over the
## patch. So each island gets the weights computed at its own centroid, and every
## vertex in it takes those weights. Patches then move rigidly; neighbouring
## patches at the same body part move together; nothing inside a patch can separate
## because nothing inside it is driven by two different bones.
##
## For a large island the centroid is a poor representative (a 0.6 m leg patch), so
## island size picks the mode: small islands are uniform, big ones fall back to
## per-vertex distance weights, which are smooth enough to survive.
##
##   & $g --path <proj> -s probe_island_weights.gd mike_fixed

const MODELS := {
	"mike_fixed": "res://assets/people/mike_fixed.glb",
	"hopper": "res://assets/people/eric.glb",
	"carla": "res://assets/people/carla.glb",
	"eleven": "res://assets/people/claudia.glb",
}
const OUT := "res://shots/islandw"
const FALL_POW := 4.0
const UNIFORM_MAX := 400        # islands at or below this many verts go rigid

var _who := "mike_fixed"


func _initialize() -> void:
	if OS.get_cmdline_user_args().size() > 0:
		_who = String(OS.get_cmdline_user_args()[0])
	await _run()
	quit()


func _run() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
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
	var inst: Node3D = (load(String(MODELS[_who])) as PackedScene).instantiate()
	vp.add_child(inst)
	for i in 6:
		await process_frame
	var sk := _skel(inst)
	var mi := _mesh(inst)
	sk.reset_bone_poses()
	print("  %s %s" % [_who, _reskin(sk, mi)])
	for i in 2:
		await process_frame
	cam.global_position = Vector3(0, 0.92, 2.4)
	cam.look_at(Vector3(0, 0.80, 0), Vector3.UP)
	await _shot(vp, "%s_isl_rest" % _who)
	for deg in [45, 90]:
		for side in ["l", "r"]:
			var ua := _find_bone(sk, "upperarm", side)
			if ua < 0:
				continue
			sk.set_bone_pose_rotation(ua,
				Quaternion(Vector3(0, 0, 1), deg_to_rad(float(deg))) \
				* sk.get_bone_pose_rotation(ua))
		for i in 2:
			await process_frame
		await _shot(vp, "%s_isl_arm%d" % [_who, deg])
	quit()


func _reskin(sk: Skeleton3D, mi: MeshInstance3D) -> String:
	var arr: Array = mi.mesh.surface_get_arrays(0)
	var verts: PackedVector3Array = arr[Mesh.ARRAY_VERTEX]
	var idx: PackedInt32Array = arr[Mesh.ARRAY_INDEX]
	var nv := verts.size()
	var nb := mi.skin.get_bind_count()
	var sa := PackedVector3Array()
	var sb := PackedVector3Array()
	sa.resize(nb)
	sb.resize(nb)
	for b in nb:
		var nm := String(mi.skin.get_bind_name(b))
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
					if d.length() > 1e-5:
						e = sk.get_bone_global_rest(c).origin
						break
		if e.distance_to(a) < 1e-4:
			e = a + Vector3(0, -0.07, 0)
		sa[b] = a
		sb[b] = e
	# islands
	var uf := PackedInt32Array()
	uf.resize(nv)
	for v in nv:
		uf[v] = v
	for t in range(0, idx.size(), 3):
		_union(uf, int(idx[t]), int(idx[t + 1]))
		_union(uf, int(idx[t]), int(idx[t + 2]))
	var groups := {}
	for v in nv:
		var r := _find(uf, v)
		if not groups.has(r):
			groups[r] = PackedInt32Array()
		var g: PackedInt32Array = groups[r]
		g.append(v)
		groups[r] = g
	var out_b := PackedInt32Array()
	var out_w := PackedFloat32Array()
	out_b.resize(nv * 4)
	out_w.resize(nv * 4)
	var rigid := 0
	var loose := 0
	for r in groups:
		var g: PackedInt32Array = groups[r]
		var rigid_island := g.size() <= UNIFORM_MAX
		var c := Vector3.ZERO
		for v in g:
			c += verts[v]
		c /= float(g.size())
		var bc: Array = []
		for b in nb:
			bc.append([_seg(c, sa[b], sb[b]), b])
		bc.sort_custom(func(x, y): return float(x[0]) < float(y[0]))
		var cw: Array = []
		var ctot := 0.0
		for k in 4:
			var d := maxf(float((bc[k] as Array)[0]), 0.02)
			var w := pow(1.0 / d, FALL_POW)
			cw.append([w, int((bc[k] as Array)[1])])
			ctot += w
		if rigid_island:
			rigid += 1
		else:
			loose += 1
		for v in g:
			if rigid_island:
				for k in 4:
					out_b[v * 4 + k] = int((cw[k] as Array)[1])
					out_w[v * 4 + k] = float((cw[k] as Array)[0]) / ctot
				continue
			var p := verts[v]
			var vs: Array = []
			for b in nb:
				vs.append([_seg(p, sa[b], sb[b]), b])
			vs.sort_custom(func(x, y): return float(x[0]) < float(y[0]))
			var tot := 0.0
			for k in 4:
				var d := maxf(float((vs[k] as Array)[0]), 0.02)
				var w := pow(1.0 / d, FALL_POW)
				out_b[v * 4 + k] = int((vs[k] as Array)[1])
				out_w[v * 4 + k] = w
				tot += w
			for k in 4:
				out_w[v * 4 + k] /= tot
	arr[Mesh.ARRAY_BONES] = out_b
	arr[Mesh.ARRAY_WEIGHTS] = out_w
	var out := ArrayMesh.new()
	out.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arr)
	for si2 in mi.mesh.get_surface_count():
		out.surface_set_material(si2, mi.mesh.surface_get_material(si2))
	mi.mesh = out
	return "%d verts, %d islands (%d rigid, %d per-vertex)" % [
		nv, groups.size(), rigid, loose]


func _seg(p: Vector3, a: Vector3, b: Vector3) -> float:
	var ab := b - a
	var l2 := ab.length_squared()
	if l2 < 1e-9:
		return p.distance_to(a)
	var t := clampf((p - a).dot(ab) / l2, 0.0, 1.0)
	return p.distance_to(a + ab * t)


func _find(uf: PackedInt32Array, a: int) -> int:
	while uf[a] != a:
		uf[a] = uf[uf[a]]
		a = uf[a]
	return a


func _union(uf: PackedInt32Array, a: int, b: int) -> void:
	var ra := _find(uf, a)
	var rb := _find(uf, b)
	if ra != rb:
		uf[rb] = ra


func _find_bone(sk: Skeleton3D, needle: String, side: String) -> int:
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
