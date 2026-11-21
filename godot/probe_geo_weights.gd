extends SceneTree
## Rebuild skin weights from GEODESIC distance over the mesh surface, not Euclidean.
##
## Why Euclidean fails, measured: the arms hang against the torso, so an upperarm
## bone is as close to the jacket front as the spine bone is. `probe_weight_rebuild`
## rebuilt on Euclidean distance and the jacket shattered into shards — neighbouring
## vertices flipped between spine and arm, and when the arm lifted they flew apart.
## The asset's own field has the mirror-image defect: `hand_r` owns vertices down to
## y=0.33 on a 1.45 m body, i.e. the shin.
##
## Geodesic distance fixes both. Travelling along the surface from the wrist to the
## thigh means going up the arm and through the shoulder — half a metre of mesh —
## where Euclidean says 5 cm. So a wrist can no longer claim a shin, and a shoulder
## can no longer claim the opposite hip.
##
## Then the per-bone fields are inverse-power weighted, top four, normalised, and
## smoothed along the surface. Facial bones keep their authored weights: no distance
## rule can know the lower lip belongs to the jaw rather than the chin.
##
##   & $g --path <proj> -s probe_geo_weights.gd mike_real [arm|both]

const MODELS := {
	"mike_fixed": "res://assets/people/mike_fixed.glb",
	"mike_real": "res://assets/people/mike_real.glb",
	"hopper": "res://assets/people/eric.glb",
	"carla": "res://assets/people/carla.glb",
	"eleven": "res://assets/people/claudia.glb",
}
const OUT := "res://shots/geo"

## Geodesic reach of one bone's field. Beyond this a bone contributes nothing, so
## the propagation can stop early and 88 bones stay affordable.
const REACH := 0.55
const FALL_POW := 3.0
const KEEP := 4
const SMOOTH := 6
const FACE := ["jaw", "mouth_l", "mouth_r", "eye_l", "eye_r", "eyelid_l", "eyelid_r"]
## Shell-to-shell bridges. Cloth layers (jacket over shirt over skin) share no
## edges, so the geodesic walk cannot leave one for another. Each vertex links to
## its BRIDGE_K nearest neighbours within BRIDGE_R, which is short enough that a
## sleeve still belongs to the arm it wraps and long enough to cross a 2-3 cm
## garment gap.
const BRIDGE_R := 0.05
const BRIDGE_K := 4


func _initialize() -> void:
	await _run()
	quit()


func _run() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	var args := OS.get_cmdline_user_args()
	var who := "mike_real" if args.size() < 1 else String(args[0])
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
	var t0 := Time.get_ticks_msec()
	var stats := _rebuild(sk, mi)
	print("  %s rebuild: %s  (%d ms)" % [who, stats, Time.get_ticks_msec() - t0])
	for i in 2:
		await process_frame
	cam.global_position = Vector3(0, 0.92, 2.4)
	cam.look_at(Vector3(0, 0.80, 0), Vector3.UP)
	await _shot(vp, "%s_geo_rest" % who)
	# Front view of a lifted arm, and a three-quarter of both, which is the pose the
	# gestures actually put the character in.
	for deg in [45, 90]:
		for side in ["l", "r"]:
			var ua := _find(sk, "upperarm", side)
			if ua < 0:
				continue
			sk.set_bone_pose_rotation(ua,
				Quaternion(Vector3(0, 0, 1), deg_to_rad(float(deg))) \
				* sk.get_bone_pose_rotation(ua))
		for i in 2:
			await process_frame
		await _shot(vp, "%s_geo_arm%d" % [who, deg])
	quit()


func _rebuild(sk: Skeleton3D, mi: MeshInstance3D) -> String:
	var arr: Array = mi.mesh.surface_get_arrays(0)
	var verts: PackedVector3Array = arr[Mesh.ARRAY_VERTEX]
	var idx: PackedInt32Array = arr[Mesh.ARRAY_INDEX]
	var nv := verts.size()
	var nb := mi.skin.get_bind_count()
	var old_b: PackedInt32Array = arr[Mesh.ARRAY_BONES]
	var old_w: PackedFloat32Array = arr[Mesh.ARRAY_WEIGHTS]
	# --- segments per bind
	var sa := PackedVector3Array()
	var sb := PackedVector3Array()
	var names: Array = []
	sa.resize(nb)
	sb.resize(nb)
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
					if d.length() > 1e-5:
						e = sk.get_bone_global_rest(c).origin
						break
		if e.distance_to(a) < 1e-4:
			e = a + Vector3(0, -0.07, 0)
		sa[b] = a
		sb[b] = e
	# --- CSR adjacency
	var deg := PackedInt32Array()
	deg.resize(nv)
	for t in range(0, idx.size(), 3):
		deg[idx[t]] += 2
		deg[idx[t + 1]] += 2
		deg[idx[t + 2]] += 2
	# Bridge the surface islands. The jacket, the shirt and the jeans are separate
	# closed shells that overlap in space but share no edge, so a purely topological
	# walk from the wrist never reaches the jacket — the first geodesic rebuild
	# handed the jacket to the nearest ARM bone and it shattered into flat shards
	# the moment the arm moved. Every vertex therefore also connects to its k
	# nearest vertices within a short radius, so a shell that overlaps the body
	# inherits the body's field where the two surfaces face each other.
	var bridge := PackedInt32Array()
	var bridge_len := PackedFloat32Array()
	_bridge(nv, verts, BRIDGE_R, BRIDGE_K, bridge, bridge_len)
	var bdeg := PackedInt32Array()
	bdeg.resize(nv)
	for i in range(0, bridge.size(), 2):
		bdeg[bridge[i]] += 1
		bdeg[bridge[i + 1]] += 1
	var total_deg := PackedInt32Array()
	total_deg.resize(nv)
	for v in nv:
		total_deg[v] = deg[v] + bdeg[v]
	var start := PackedInt32Array()
	start.resize(nv + 1)
	var acc := 0
	for v in nv:
		start[v] = acc
		acc += total_deg[v]
	start[nv] = acc
	var nbr := PackedInt32Array()
	var nlen := PackedFloat32Array()
	nbr.resize(acc)
	nlen.resize(acc)
	var fill := start.duplicate()
	fill.resize(nv)
	for t in range(0, idx.size(), 3):
		var a2 := int(idx[t])
		var b2 := int(idx[t + 1])
		var c2 := int(idx[t + 2])
		_add(nbr, nlen, fill, verts, a2, b2)
		_add(nbr, nlen, fill, verts, b2, a2)
		_add(nbr, nlen, fill, verts, a2, c2)
		_add(nbr, nlen, fill, verts, c2, a2)
		_add(nbr, nlen, fill, verts, b2, c2)
		_add(nbr, nlen, fill, verts, c2, b2)
	for i in range(0, bridge.size(), 2):
		var p1 := int(bridge[i])
		var p2 := int(bridge[i + 1])
		_add(nbr, nlen, fill, verts, p1, p2)
		_add(nbr, nlen, fill, verts, p2, p1)
	# --- per-bone geodesic field
	var field := PackedFloat32Array()
	field.resize(nv * nb)
	var locked := PackedByteArray()
	locked.resize(nv)
	for v in nv:
		for k in 4:
			var o := v * 4 + k
			if o >= old_b.size() or float(old_w[o]) < 0.05:
				continue
			var bi := int(old_b[o])
			if bi >= 0 and bi < nb and FACE.has(String(names[bi])):
				locked[v] = 1
	# A bone with no vertex near it (spine bones sit inside the body) still needs a
	# seed; the nearest vertex by segment distance is used, so every bone has one.
	var seeded := 0
	for b in nb:
		var seeds := PackedInt32Array()
		for v in nv:
			if _seg(verts[v], sa[b], sb[b]) < 0.055:
				seeds.append(v)
		if seeds.size() == 0:
			var best := 0
			var bd := 1e9
			for v in nv:
				var d := _seg(verts[v], sa[b], sb[b])
				if d < bd:
					bd = d
					best = v
			seeds.append(best)
		seeded += 1
		var dist := _brushfire(nv, start, nbr, nlen, seeds)
		for v in nv:
			var d := dist[v]
			if d < 1e38:
				field[v * nb + b] = pow(1.0 / maxf(d, 0.012), FALL_POW)
	# --- normalise, smooth, extract
	var best := PackedInt32Array()
	best.resize(nv * KEEP)
	for v in nv:
		if locked[v] == 1:
			continue
		var tot := 0.0
		for b in nb:
			tot += field[v * nb + b]
		if tot <= 0.0:
			var nbz := _nearest_bind(verts[v], sa, sb, nb)
			field[v * nb + nbz] = 1.0
			tot = 1.0
		var order: Array = []
		for b in nb:
			if field[v * nb + b] > 0.0:
				order.append([field[v * nb + b], b])
		order.sort_custom(func(x, y): return float(x[0]) > float(y[0]))
		for k in KEEP:
			best[v * KEEP + k] = int((order[k] as Array)[1]) if k < order.size() else -1
		for k in KEEP:
			var b := int(best[v * KEEP + k])
			if b >= 0:
				field[v * nb + b] /= tot
	for p in SMOOTH:
		var tmp := field.duplicate()
		for v in nv:
			if locked[v] == 1:
				continue
			var s := start[v]
			var e2 := start[v + 1]
			if e2 <= s:
				continue
			var cnt := e2 - s
			for k in KEEP:
				var b := int(best[v * KEEP + k])
				if b < 0:
					continue
				var sum := field[v * nb + b]
				for q in range(s, e2):
					sum += field[int(nbr[q]) * nb + b]
				tmp[v * nb + b] = sum / float(cnt + 1)
		field = tmp
	var out_b := PackedInt32Array()
	var out_w := PackedFloat32Array()
	out_b.resize(nv * 4)
	out_w.resize(nv * 4)
	for v in nv:
		if locked[v] == 1:
			for k in 4:
				var o := v * 4 + k
				out_b[v * 4 + k] = int(old_b[o]) if o < old_b.size() else 0
				out_w[v * 4 + k] = float(old_w[o]) if o < old_w.size() else 0.0
			continue
		var order: Array = []
		for b in nb:
			var w := field[v * nb + b]
			if w > 0.0015:
				order.append([w, b])
		order.sort_custom(func(x, y): return float(x[0]) > float(y[0]))
		# A vertex further than REACH from every bone's geodesic field gets an empty
		# list, and four zero weights collapse it to the origin — which is what the
		# first render showed as black spikes between the legs. Fall back to the
		# nearest bind by straight-line distance, which is always defined.
		if order.size() == 0:
			out_b[v * 4] = _nearest_bind(verts[v], sa, sb, nb)
			out_w[v * 4] = 1.0
			continue
		var tot := 0.0
		for k in mini(4, order.size()):
			tot += float((order[k] as Array)[0])
		for k in 4:
			if k < order.size() and tot > 0.0:
				out_b[v * 4 + k] = int((order[k] as Array)[1])
				out_w[v * 4 + k] = float((order[k] as Array)[0]) / tot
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
	var lk := 0
	for v in nv:
		if locked[v] == 1:
			lk += 1
	return "%d verts, %d bones seeded, %d face-locked" % [nv, seeded, lk]


## k-nearest-neighbour pairs within `r`, deduplicated. A uniform grid keeps this
## O(V) instead of O(V^2); with 11k vertices the naive version already took most of
## a second per pass and the scans have four times as many.
func _bridge(nv: int, verts: PackedVector3Array, r: float, k: int,
		pairs: PackedInt32Array, lens: PackedFloat32Array) -> void:
	var inv := 1.0 / r
	var grid := {}
	for v in nv:
		var key := Vector3i(
			int(floor(verts[v].x * inv)),
			int(floor(verts[v].y * inv)),
			int(floor(verts[v].z * inv)))
		if not grid.has(key):
			grid[key] = PackedInt32Array()
		var cell: PackedInt32Array = grid[key]
		cell.append(v)
		grid[key] = cell
	for v in nv:
		var p := verts[v]
		var key := Vector3i(
			int(floor(p.x * inv)), int(floor(p.y * inv)), int(floor(p.z * inv)))
		var cands: Array = []
		for dx in [-1, 0, 1]:
			for dy in [-1, 0, 1]:
				for dz in [-1, 0, 1]:
					var nk := Vector3i(key.x + dx, key.y + dy, key.z + dz)
					if not grid.has(nk):
						continue
					for u in (grid[nk] as PackedInt32Array):
						if u == v:
							continue
						var d := p.distance_to(verts[u])
						if d <= r:
							cands.append([d, u])
		if cands.is_empty():
			continue
		cands.sort_custom(func(x, y): return float(x[0]) < float(y[0]))
		for i in mini(k, cands.size()):
			var d := float((cands[i] as Array)[0])
			var u := int((cands[i] as Array)[1])
			pairs.append(v)
			pairs.append(u)
			lens.append(d)


func _add(nbr: PackedInt32Array, nlen: PackedFloat32Array, fill: PackedInt32Array,
		verts: PackedVector3Array, a: int, b: int) -> void:
	var at := fill[a]
	fill[a] = at + 1
	nbr[at] = b
	nlen[at] = verts[a].distance_to(verts[b])


## Single-source (multi-seed) shortest path over the mesh graph, cut off at REACH.
## A binary heap keeps it O(E log V) instead of the O(V*E) a repeated relaxation
## would cost; on 11k vertices and 88 bones the difference is seconds.
func _brushfire(nv: int, start: PackedInt32Array, nbr: PackedInt32Array,
		nlen: PackedFloat32Array, seeds: PackedInt32Array) -> PackedFloat32Array:
	var dist := PackedFloat32Array()
	dist.resize(nv)
	dist.fill(1e38)
	var hp_d := PackedFloat32Array()
	var hp_v := PackedInt32Array()
	for s in seeds:
		dist[s] = 0.0
		_push(hp_d, hp_v, 0.0, s)
	while hp_d.size() > 0:
		var top := _pop(hp_d, hp_v)
		var d0: float = top[0]
		var v: int = top[1]
		if d0 > dist[v]:
			continue
		if d0 > REACH:
			break
		for q in range(start[v], start[v + 1]):
			var u := int(nbr[q])
			var nd := d0 + float(nlen[q])
			if nd < dist[u]:
				dist[u] = nd
				_push(hp_d, hp_v, nd, u)
	return dist


func _push(d: PackedFloat32Array, v: PackedInt32Array, dv: float, vv: int) -> void:
	d.append(dv)
	v.append(vv)
	var i := d.size() - 1
	while i > 0:
		var p := (i - 1) / 2
		if d[p] <= d[i]:
			break
		var td := d[p]
		d[p] = d[i]
		d[i] = td
		var tv := v[p]
		v[p] = v[i]
		v[i] = tv
		i = p


func _pop(d: PackedFloat32Array, v: PackedInt32Array) -> Array:
	var out := [d[0], v[0]]
	var last_d := d[d.size() - 1]
	var last_v := v[v.size() - 1]
	d.remove_at(d.size() - 1)
	v.remove_at(v.size() - 1)
	if d.size() > 0:
		d[0] = last_d
		v[0] = last_v
		var i := 0
		var n := d.size()
		while true:
			var l := i * 2 + 1
			var r := l + 1
			var m := i
			if l < n and d[l] < d[m]:
				m = l
			if r < n and d[r] < d[m]:
				m = r
			if m == i:
				break
			var td := d[m]
			d[m] = d[i]
			d[i] = td
			var tv := v[m]
			v[m] = v[i]
			v[i] = tv
			i = m
	return out


func _nearest_bind(p: Vector3, sa: PackedVector3Array, sb: PackedVector3Array,
		nb: int) -> int:
	var best := 0
	var bd := 1e9
	for b in nb:
		var d := _seg(p, sa[b], sb[b])
		if d < bd:
			bd = d
			best = b
	return best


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