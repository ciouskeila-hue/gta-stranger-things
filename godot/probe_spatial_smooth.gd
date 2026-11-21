extends SceneTree
## Euclidean weights PLUS spatial smoothing, which is the one thing every earlier
## attempt lacked.
##
## Measured chain, so each step is justified rather than guessed:
##   - mike's mesh is 1082 disconnected shells (largest 156 verts). Vertex sharing
##     was lost on export, so the surface is continuous in SPACE but not in
##     TOPOLOGY. `probe_islands.gd` measured it; hopper, by contrast, has 31.
##   - Every topological repair therefore smooths only INSIDE a 10-vertex speck and
##     leaves 1082 hard weight boundaries: the flat black shards in the renders.
##   - Plain Euclidean rebuild (`probe_weight_rebuild`) fixed rest and 30 degrees
##     and still shredded at 60, for the same reason.
## So neighbours must be found in SPACE. This builds a radius graph over vertex
## positions, seeds bone weights from distance to each bone's rest segment, and
## Laplacian-smooths over that graph. Two specks 5 mm apart then agree on their
## weights, so no boundary is left to pull apart.
##
##   & $g --path <proj> -s probe_spatial_smooth.gd mike_fixed [radius] [passes]

const MODELS := {
	"mike_fixed": "res://assets/people/mike_fixed.glb",
	"hopper": "res://assets/people/eric.glb",
	"carla": "res://assets/people/carla.glb",
	"eleven": "res://assets/people/claudia.glb",
}
const OUT := "res://shots/spatial"
const FALL_POW := 4.0
const KEEP := 4

var _who := "mike_fixed"
var _radius := 0.035
var _passes := 6


func _initialize() -> void:
	var a := OS.get_cmdline_user_args()
	if a.size() > 0:
		_who = String(a[0])
	if a.size() > 1:
		_radius = float(String(a[1]))
	if a.size() > 2:
		_passes = int(String(a[2]))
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
	var t0 := Time.get_ticks_msec()
	print("  %s %s" % [_who, _reskin(sk, mi)])
	print("  took %d ms" % (Time.get_ticks_msec() - t0))
	for i in 2:
		await process_frame
	cam.global_position = Vector3(0, 0.92, 2.4)
	cam.look_at(Vector3(0, 0.80, 0), Vector3.UP)
	await _shot(vp, "%s_sp_rest" % _who)
	for deg in [30, 60, 90]:
		for side in ["l", "r"]:
			var ua := _bone(sk, "upperarm", side)
			if ua < 0:
				continue
			sk.set_bone_pose_rotation(ua,
				Quaternion(Vector3(0, 0, 1), deg_to_rad(float(deg))) \
				* sk.get_bone_pose_rotation(ua))
		for i in 2:
			await process_frame
		await _shot(vp, "%s_sp_arm%d" % [_who, deg])
	quit()


func _reskin(sk: Skeleton3D, mi: MeshInstance3D) -> String:
	var arr: Array = mi.mesh.surface_get_arrays(0)
	var verts: PackedVector3Array = arr[Mesh.ARRAY_VERTEX]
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
	# --- spatial neighbourhood, CSR
	var inv := 1.0 / _radius
	var grid := {}
	for v in nv:
		var key := Vector3i(int(floor(verts[v].x * inv)), int(floor(verts[v].y * inv)),
			int(floor(verts[v].z * inv)))
		if not grid.has(key):
			grid[key] = PackedInt32Array()
		var cell: PackedInt32Array = grid[key]
		cell.append(v)
		grid[key] = cell
	var nbr := PackedInt32Array()
	var start := PackedInt32Array()
	start.resize(nv + 1)
	for v in nv:
		start[v] = nbr.size()
		var p := verts[v]
		var key := Vector3i(int(floor(p.x * inv)), int(floor(p.y * inv)),
			int(floor(p.z * inv)))
		for dx in [-1, 0, 1]:
			for dy in [-1, 0, 1]:
				for dz in [-1, 0, 1]:
					var nk := Vector3i(key.x + dx, key.y + dy, key.z + dz)
					if not grid.has(nk):
						continue
					for u in (grid[nk] as PackedInt32Array):
						if u != v and p.distance_squared_to(verts[u]) <= _radius * _radius:
							nbr.append(u)
	start[nv] = nbr.size()
	# --- seed: inverse-power distance to each bone segment, top KEEP
	var field := PackedFloat32Array()
	field.resize(nv * nb)
	var best := PackedInt32Array()
	best.resize(nv * KEEP)
	for v in nv:
		var ds: Array = []
		for b in nb:
			ds.append(_seg(verts[v], sa[b], sb[b]))
		var order: Array = []
		for b in nb:
			order.append(b)
		order.sort_custom(func(x, y): return float(ds[x]) < float(ds[y]))
		var tot := 0.0
		for k in KEEP:
			var b := int(order[k])
			best[v * KEEP + k] = b
			var w := pow(1.0 / maxf(float(ds[b]), 0.02), FALL_POW)
			field[v * nb + b] = w
			tot += w
		if tot > 0.0:
			for k in KEEP:
				field[v * nb + int(best[v * KEEP + k])] /= tot
	# --- smooth over SPACE
	for p in _passes:
		var tmp := field.duplicate()
		for v in nv:
			var s := start[v]
			var e := start[v + 1]
			if e <= s:
				continue
			var cnt := e - s
			for k in KEEP:
				var b := int(best[v * KEEP + k])
				var acc := field[v * nb + b]
				for q in range(s, e):
					acc += field[int(nbr[q]) * nb + b]
				tmp[v * nb + b] = acc / float(cnt + 1)
		field = tmp
	# --- extract top 4, renormalise
	var out_b := PackedInt32Array()
	var out_w := PackedFloat32Array()
	out_b.resize(nv * 4)
	out_w.resize(nv * 4)
	for v in nv:
		var cand: Array = []
		for b in nb:
			var w := field[v * nb + b]
			if w > 0.002:
				cand.append([w, b])
		cand.sort_custom(func(x, y): return float(x[0]) > float(y[0]))
		if cand.size() == 0:
			out_b[v * 4] = int(best[v * KEEP])
			out_w[v * 4] = 1.0
			continue
		var tot := 0.0
		for k in mini(4, cand.size()):
			tot += float((cand[k] as Array)[0])
		for k in 4:
			if k < cand.size() and tot > 0.0:
				out_b[v * 4 + k] = int((cand[k] as Array)[1])
				out_w[v * 4 + k] = float((cand[k] as Array)[0]) / tot
			else:
				out_b[v * 4 + k] = out_b[v * 4]
				out_w[v * 4 + k] = 0.0
	arr[Mesh.ARRAY_BONES] = out_b
	arr[Mesh.ARRAY_WEIGHTS] = out_w
	var out := ArrayMesh.new()
	out.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arr)
	for si2 in mi.mesh.get_surface_count():
		out.surface_set_material(si2, mi.mesh.surface_get_material(si2))
	mi.mesh = out
	return "verts=%d binds=%d radius=%.3f passes=%d" % [nv, nb, _radius, _passes]


func _seg(p: Vector3, a: Vector3, b: Vector3) -> float:
	var ab := b - a
	var l2 := ab.length_squared()
	if l2 < 1e-9:
		return p.distance_to(a)
	var t := clampf((p - a).dot(ab) / l2, 0.0, 1.0)
	return p.distance_to(a + ab * t)


func _bone(sk: Skeleton3D, needle: String, side: String) -> int:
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