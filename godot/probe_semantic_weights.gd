extends SceneTree
## Semantic weights for a scanned body whose arms hang against the torso.
##
## The chain of measurements that forced this design, so nothing here is a guess:
##
##   1. Euclid fails. `probe_spatial_smooth.gd` seeded by straight-line distance
##      to each bone segment. With the arms hanging at the sides — which is how
##      mike was scanned, hands in pockets — the upperarm segment passes within
##      3-5 cm of the hip of the jeans. So the top of the thigh received ARM
##      weight while the knee received LEG weight. Lifting the arm then stretched
##      the whole leg into the denim sail in shots/_zoom/spatial_mike.png.
##   2. Spatial smoothing cannot repair that. It is a semantic boundary, not a
##      sampling artifact; averaging across it only smears the sail wider.
##   3. Topology CAN. Walking from the wrist to the hip is 0.5 m of surface going
##      up the arm and through the shoulder; the straight line is 4 cm. So distance
##      ALONG the mesh is the one metric that separates "cloth lying near the arm"
##      from "cloth belonging to the arm".
##
## Bridges are OFF here on purpose. `probe_geo_weights.gd` added shell-to-shell
## bridges so the field could cross between clothing layers, and mike's jacket
## shattered: the bridges let the arm field leak straight into the coat. Without
## bridges a shell that touches nothing keeps its own field, which is exactly what
## a 10-vertex speck needs (all its vertices are within a few millimetres, so they
## land on one bone and move rigidly — correct).
##
## Tiny specks are then softened with a short spatial pass, at a radius well under
## a garment gap, purely so two specks facing each other agree and no seam pops.
##
##   & $g --path <proj> -s probe_semantic_weights.gd [model] [passes] [radius]

const MODELS := {
	"mike_fixed": "res://assets/people/mike_fixed.glb",
	"hopper": "res://assets/people/eric.glb",
	"carla": "res://assets/people/carla.glb",
	"eleven": "res://assets/people/claudia.glb",
}
const OUT := "res://shots/sem"
const REACH := 0.55
const FALL_POW := 3.0
const KEEP := 4
## Bones whose weights must NOT be recomputed. No distance rule can know that the
## lower lip belongs to the jaw rather than the chin — the chin is closer. Rebuilding
## them is what tore the face into shards in shots/_zoom/sem_mike5.png. The authored
## facial weights are correct and are kept verbatim.
const FACE := ["jaw", "mouth", "eye", "eyelid", "brow", "lip", "tongue", "teeth"]
## How far past its closest vertex a bone may still seed.
##
## This must be ZERO, and that is the whole point of welding the seam first. Any
## margin is a straight-line rule, and with the arms hanging at his sides — how mike
## was scanned, hands in pockets — the upperarm segment passes within 3 cm of the hip
## of the jeans. A 7 cm margin therefore seeded the whole upper thigh as ARM, and
## lifting the arm dragged the leg out sideways (shots/_zoom/sem_mike3.png, legs).
##
## With the seam welded, a single seed is no longer a weak field: the walk can now
## leave the sleeve, cross into the shoulder and reach the entire jacket, so the
## field is genuinely GEODESIC from one point. Distance along the surface from the
## sleeve to the hip of the jeans is a metre up the arm and through the torso, not
## 3 cm, so the leg keeps its own bones.
const NEAR_MARGIN := 0.0

var _who := "mike_fixed"
var _passes := 2
var _radius := 0.02


func _initialize() -> void:
	var a := OS.get_cmdline_user_args()
	if a.size() > 0:
		_who = String(a[0])
	if a.size() > 1:
		_passes = int(String(a[1]))
	if a.size() > 2:
		_radius = float(String(a[2]))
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
	await _shot(vp, "%s_sem_rest" % _who)
	# Abduction (about Z) is the direction that tore. Flexion (about X) is what a
	# gesture actually uses when reaching forward. Both are rendered so the fix is
	# judged on the motion the game performs, not on the one that flatters it.
	for probe in [["z", 30], ["z", 60], ["x", 45]]:
		var axis := Vector3(0, 0, 1) if String(probe[0]) == "z" else Vector3(1, 0, 0)
		for side in ["l", "r"]:
			var ua := _find(sk, "upperarm", side)
			if ua < 0:
				continue
			sk.set_bone_pose_rotation(ua,
				Quaternion(axis, deg_to_rad(float(probe[1]))) \
				* sk.get_bone_pose_rotation(ua))
		for i in 2:
			await process_frame
		await _shot(vp, "%s_sem_%s%d" % [_who, String(probe[0]), int(probe[1])])
	quit()


func _reskin(sk: Skeleton3D, mi: MeshInstance3D) -> String:
	var arr: Array = mi.mesh.surface_get_arrays(0)
	var verts: PackedVector3Array = arr[Mesh.ARRAY_VERTEX]
	var idx: PackedInt32Array = arr[Mesh.ARRAY_INDEX]
	var nv := verts.size()
	var nb := mi.skin.get_bind_count()
	var old_b: PackedInt32Array = arr[Mesh.ARRAY_BONES]
	var old_w: PackedFloat32Array = arr[Mesh.ARRAY_WEIGHTS]
	var names: Array = []
	var sa := PackedVector3Array()
	var sb := PackedVector3Array()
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
	# --- weld the exporter's seam so a surface walk can cross a patch boundary.
	# 10730 triangles that need only ~5365 vertices carry 11610, i.e. nearly half the
	# buffer is duplicated; and the union-find in `probe_islands.gd` reads that
	# duplication as 1082 separate shells of about 10 vertices each. The surface is
	# continuous in SPACE but the index buffer does not say so, so a surface walk
	# stops dead at every seam and the field behind a seam is seeded from scratch by
	# whatever bone happens to be closest — the arm.
	#
	# Vertices at the same position within 0.1 mm are therefore linked in the
	# ADJACENCY ONLY. The vertex buffer, normals and UVs are untouched, so the render
	# is unchanged; all that changes is that the walk may continue.
	var weld := _weld_pairs(nv, verts)
	var npair := weld.size() / 2
	# --- CSR adjacency: surface edges plus welded seams
	var start := PackedInt32Array()
	start.resize(nv + 1)
	for t in range(0, idx.size(), 3):
		for k in 3:
			start[int(idx[t + k]) + 1] += 2
	for p in npair:
		start[int(weld[p * 2]) + 1] += 1
		start[int(weld[p * 2 + 1]) + 1] += 1
	var acc := 0
	for v in nv:
		acc += start[v + 1]
		start[v + 1] = acc
	var fill := start.duplicate()
	fill.resize(nv)
	var nbr := PackedInt32Array()
	var nlen := PackedFloat32Array()
	nbr.resize(acc)
	nlen.resize(acc)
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
	# Both endpoints are known up front here, so the seam edges are written directly
	# instead of being staged through a marker.
	for p in npair:
		var u := int(weld[p * 2])
		var w := int(weld[p * 2 + 1])
		var au := fill[u]
		fill[u] = au + 1
		nbr[au] = w
		nlen[au] = 0.0
		var aw := fill[w]
		fill[w] = aw + 1
		nbr[aw] = u
		nlen[aw] = 0.0
	# --- per-bone surface distance
	var field := PackedFloat32Array()
	field.resize(nv * nb)
	var seeded := 0
	var empty := 0
	# Seeding by an absolute radius starved every INTERIOR bone. The spine and the
	# clavicles sit inside the torso, so no jacket vertex is within 5.5 cm of them;
	# each fell back to a SINGLE nearest vertex, and a one-point field loses to the
	# arm's field a few centimetres away. The whole chest of the jacket was therefore
	# handed to `upperarm`, which is exactly the shard explosion in
	# shots/_zoom/sem_mike.png at x45.
	#
	# So: a bone with any nearby surface seeds everything within `NEAR_MARGIN` of the
	# closest vertex it has. The interior bone then owns a contiguous patch of the
	# garment over it, and the boundary between it and the sleeve lands at the
	# shoulder, where it belongs.
	for b in nb:
		var seeds := PackedInt32Array()
		var near := 1e9
		for v in nv:
			var d := _seg(verts[v], sa[b], sb[b])
			if d < near:
				near = d
		var cut := near + NEAR_MARGIN
		for v in nv:
			if _seg(verts[v], sa[b], sb[b]) <= cut:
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
			empty += 1
		seeded += 1
		var dist := _brushfire(nv, start, nbr, nlen, seeds)
		for v in nv:
			var d := dist[v]
			if d < 1e38:
				field[v * nb + b] = pow(1.0 / maxf(d, 0.012), FALL_POW)
	# --- normalise, top KEEP
	var best := PackedInt32Array()
	best.resize(nv * KEEP)
	for v in nv:
		var tot := 0.0
		for b in nb:
			tot += field[v * nb + b]
		if tot <= 0.0:
			field[v * nb + _nearest(verts[v], sa, sb, nb)] = 1.0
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
	# --- short spatial pass so two specks facing each other agree
	if _passes > 0:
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
		var sstart := PackedInt32Array()
		sstart.resize(nv + 1)
		var snbr := PackedInt32Array()
		for v in nv:
			sstart[v] = snbr.size()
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
								snbr.append(u)
		sstart[nv] = snbr.size()
		for p2 in _passes:
			var tmp := field.duplicate()
			for v in nv:
				var s := sstart[v]
				var e2 := sstart[v + 1]
				if e2 <= s:
					continue
				var cnt := e2 - s
				for k in KEEP:
					var b := int(best[v * KEEP + k])
					if b < 0:
						continue
					var tot2 := field[v * nb + b]
					for q in range(s, e2):
						tot2 += field[int(snbr[q]) * nb + b]
					tmp[v * nb + b] = tot2 / float(cnt + 1)
			field = tmp
	# --- extract
	var out_b := PackedInt32Array()
	var out_w := PackedFloat32Array()
	out_b.resize(nv * 4)
	out_w.resize(nv * 4)
	# A vertex is face-locked when most of its authored weight goes to a facial bone.
	# Only the dominant channel is tested: a lip vertex carries a little jaw and a
	# little chin, and testing any channel would lock the whole chin.
	var locked := PackedByteArray()
	locked.resize(nv)
	var nlocked := 0
	for v in nv:
		var topw := 0.0
		var topb := -1
		for k in 4:
			var o := v * 4 + k
			if o >= old_b.size():
				break
			if float(old_w[o]) > topw:
				topw = float(old_w[o])
				topb = int(old_b[o])
		if topb < 0 or topw < 0.4:
			continue
		var bn := String(names[topb]).to_lower()
		for needle in FACE:
			if bn.contains(String(needle)):
				locked[v] = 1
				nlocked += 1
				break
	for v in nv:
		if locked[v] == 1:
			for k in 4:
				var o := v * 4 + k
				out_b[v * 4 + k] = int(old_b[o]) if o < old_b.size() else 0
				out_w[v * 4 + k] = float(old_w[o]) if o < old_w.size() else 0.0
			continue
		var cand: Array = []
		for b in nb:
			var w := field[v * nb + b]
			if w > 0.0015:
				cand.append([w, b])
		cand.sort_custom(func(x, y): return float(x[0]) > float(y[0]))
		if cand.size() == 0:
			out_b[v * 4] = _nearest(verts[v], sa, sb, nb)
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
	# Report what the arm bones ended up owning in the leg region. This is the
	# number that has to fall: on the Euclidean field the hip of the jeans was
	# held by the hanging upperarm and the leg stretched.
	var leg_low := 0
	for v in nv:
		if verts[v].y > 0.72:
			continue
		for k in 4:
			if float(out_w[v * 4 + k]) < 0.4:
				continue
			var bn := String(names[int(out_b[v * 4 + k])]).to_lower()
			if bn.contains("arm") or bn.contains("hand") or bn.contains("shoulder"):
				leg_low += 1
				break
	arr[Mesh.ARRAY_BONES] = out_b
	arr[Mesh.ARRAY_WEIGHTS] = out_w
	var out := ArrayMesh.new()
	out.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arr)
	for si2 in mi.mesh.get_surface_count():
		out.surface_set_material(si2, mi.mesh.surface_get_material(si2))
	mi.mesh = out
	return "verts=%d binds=%d seeded=%d fallback=%d face-locked=%d | leg verts held by arm=%d" % [
		nv, nb, seeded, empty, nlocked, leg_low]


## Pairs of vertices that occupy the same position to within `EPS`, as a flat
## [a0,b0,a1,b1,...]. A uniform grid bucketed at the same epsilon finds them in
## linear time, so 11610 vertices cost milliseconds.
func _weld_pairs(nv: int, verts: PackedVector3Array) -> PackedInt32Array:
	const EPS := 1e-4
	var inv := 1.0 / EPS
	var grid := {}
	for v in nv:
		var key := Vector3i(int(floor(verts[v].x * inv)), int(floor(verts[v].y * inv)),
			int(floor(verts[v].z * inv)))
		if not grid.has(key):
			grid[key] = PackedInt32Array()
		var cell: PackedInt32Array = grid[key]
		cell.append(v)
		grid[key] = cell
	var out := PackedInt32Array()
	var done := {}
	for v in nv:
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
						if u <= v:
							continue
						if p.distance_squared_to(verts[u]) > EPS * EPS:
							continue
						var kk := v * nv + u
						if done.has(kk):
							continue
						done[kk] = true
						out.append(v)
						out.append(u)
	return out


func _add(nbr: PackedInt32Array, nlen: PackedFloat32Array, fill: PackedInt32Array,
		verts: PackedVector3Array, a: int, b: int) -> void:
	var at := fill[a]
	fill[a] = at + 1
	nbr[at] = b
	nlen[at] = verts[a].distance_to(verts[b])


func _brushfire(nv: int, start: PackedInt32Array, nbr: PackedInt32Array,
		nlen: PackedFloat32Array, seeds: PackedInt32Array) -> PackedFloat32Array:
	var dist := PackedFloat32Array()
	dist.resize(nv)
	dist.fill(1e38)
	var hd := PackedFloat32Array()
	var hv := PackedInt32Array()
	for s in seeds:
		dist[s] = 0.0
		_push(hd, hv, 0.0, s)
	while hd.size() > 0:
		var top := _pop(hd, hv)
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
				_push(hd, hv, nd, u)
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


func _nearest(p: Vector3, sa: PackedVector3Array, sb: PackedVector3Array, nb: int) -> int:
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