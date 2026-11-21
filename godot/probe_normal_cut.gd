extends SceneTree
## Can a normal-discontinuity cut separate a hand welded into a pocket?
##
## mike was scanned with his hands in his pockets. `probe_weld_islands.gd` shows his
## entire body below the neck is ONE welded shell of 5879 vertices, so the hand
## surface is literally continuous with the pocket cloth: geodesic distance from the
## hand bone to the hip of the jeans is a few centimetres, and every distance metric
## in the project has therefore handed the leg to the arm
## (shots/_zoom/sem_mike5.png).
##
## Two surfaces that merely TOUCH are not one surface: their normals disagree. A real
## seam inside one garment has nearly parallel normals. So the hypothesis is
## measurable before anything is rebuilt:
##
##   for every welded / short edge, what is the distribution of dot(n_a, n_b)?
##
## If the hand-in-pocket contact shows up as a cluster of strongly opposed normals
## while the true garment seams do not, then dropping edges below a threshold cuts
## the fusion and leaves the garment intact.
##
## It also reports the decisive end-to-end number: shortest normal-gated surface path
## from the hand_r bone's seed to the lowest hip vertex, at several thresholds. The
## path has to jump from centimetres to tens of centimetres for the cut to work.
##
##   & $g --path <proj> -s probe_normal_cut.gd [model]

const MODELS := {
	"mike_fixed": "res://assets/people/mike_fixed.glb",
	"hopper": "res://assets/people/eric.glb",
	"carla": "res://assets/people/carla.glb",
	"eleven": "res://assets/people/claudia.glb",
}
const THRESHOLDS := [1.01, 0.5, 0.3, 0.0, -0.2]

var _who := "mike_fixed"


func _initialize() -> void:
	var a := OS.get_cmdline_user_args()
	if a.size() > 0:
		_who = String(a[0])
	await _run()
	quit()


func _run() -> void:
	var inst: Node3D = (load(String(MODELS[_who])) as PackedScene).instantiate()
	get_root().add_child(inst)
	for i in 4:
		await process_frame
	var sk := _skel(inst)
	var mi := _mesh(inst)
	var arr: Array = mi.mesh.surface_get_arrays(0)
	var verts: PackedVector3Array = arr[Mesh.ARRAY_VERTEX]
	var norms: PackedVector3Array = arr[Mesh.ARRAY_NORMAL]
	var idx: PackedInt32Array = arr[Mesh.ARRAY_INDEX]
	var nv := verts.size()
	print("=== %s verts=%d normals=%d" % [_who, nv, norms.size()])
	# --- histogram of normal agreement over every candidate edge
	var hist := PackedInt32Array()
	hist.resize(21)
	var total := 0
	var weld := _weld_pairs(nv, verts)
	var near_hits := 0
	var opposed := 0
	for p in range(0, weld.size(), 2):
		var u := int(weld[p])
		var w := int(weld[p + 1])
		var d := norms[u].normalized().dot(norms[w].normalized())
		total += 1
		var bin := int(floor((d + 1.0) / 2.0 * 20.0))
		hist[clampi(bin, 0, 20)] += 1
		if d < 0.3:
			opposed += 1
			if verts[u].y < 0.95:
				near_hits += 1
	print("  welded pairs=%d  dot<0.3: %d  of which below y=0.95: %d" % [
		total, opposed, near_hits])
	var line := "  dot histogram (bin centre -1.00 .. +1.00):"
	print(line)
	var s := ""
	for i in 21:
		s += "%d " % hist[i]
	print("    " + s)
	# --- per-threshold path length from the hand seed to the lowest hip vertex
	var nb := mi.skin.get_bind_count()
	var sa := PackedVector3Array()
	var sb := PackedVector3Array()
	sa.resize(nb)
	sb.resize(nb)
	var hand_seed := -1
	var hand_bone := -1
	for b in nb:
		var nm := String(mi.skin.get_bind_name(b))
		var si := sk.find_bone(nm)
		var a2 := Vector3.ZERO
		if si >= 0:
			a2 = sk.get_bone_global_rest(si).origin
		else:
			a2 = mi.skin.get_bind_pose(b).affine_inverse().origin
		var e := a2
		if si >= 0:
			for c in sk.get_bone_count():
				if sk.get_bone_parent(c) == si:
					var d := sk.get_bone_global_rest(c).origin - a2
					if d.length() > 1e-5:
						e = sk.get_bone_global_rest(c).origin
						break
		if e.distance_to(a2) < 1e-4:
			e = a2 + Vector3(0, -0.07, 0)
		sa[b] = a2
		sb[b] = e
		if String(nm).to_lower() == "hand_r":
			hand_bone = b
	if hand_bone < 0:
		print("  no hand_r bind")
		quit()
		return
	var bd := 1e9
	var bseed := 0
	for v in nv:
		var d := _seg(verts[v], sa[hand_bone], sb[hand_bone])
		if d < bd:
			bd = d
			bseed = v
	hand_seed = bseed
	# lowest hip vertex: the region where the jeans must stay with the leg
	var target := -1
	var ty := 1e9
	for v in nv:
		var p := verts[v]
		if absf(p.x) > 0.16 or p.y < 0.55 or p.y > 0.95:
			continue
		if p.y < ty:
			ty = p.y
			target = v
	_hip_target = target
	print("  hand_r seed v=%d at (%.3f %.3f %.3f);  hip target v=%d at (%.3f %.3f %.3f)" % [
		hand_seed, verts[hand_seed].x, verts[hand_seed].y, verts[hand_seed].z,
		target, verts[target].x, verts[target].y, verts[target].z])
	for th in THRESHOLDS:
		var dist := _path(nv, verts, norms, idx, weld, hand_seed, float(th))
		print("  normal gate dot>=%+.2f : surface path to hip = %.3f m%s" % [
			float(th), float(dist[0]), "  UNREACHABLE" if float(dist[0]) > 1e37 else ""])
	quit()


## Dijkstra over surface + welded edges, skipping any edge whose endpoint normals
## disagree by more than `gate` (an edge with gate >= 1.01 keeps everything).
func _path(nv: int, verts: PackedVector3Array, norms: PackedVector3Array,
		idx: PackedInt32Array, weld: PackedInt32Array, src: int, gate: float) -> Array:
	var start := PackedInt32Array()
	start.resize(nv + 1)
	for t in range(0, idx.size(), 3):
		for k in 3:
			start[int(idx[t + k]) + 1] += 2
	for p in range(0, weld.size(), 2):
		start[int(weld[p]) + 1] += 1
		start[int(weld[p + 1]) + 1] += 1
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
	var wn := PackedVector3Array()
	wn.resize(nv)
	for v in nv:
		wn[v] = norms[v].normalized()
	var ok := func(a: int, b: int) -> bool:
		return wn[a].dot(wn[b]) >= gate
	for t in range(0, idx.size(), 3):
		var a2 := int(idx[t])
		var b2 := int(idx[t + 1])
		var c2 := int(idx[t + 2])
		_add(nbr, nlen, fill, verts, a2, b2, ok)
		_add(nbr, nlen, fill, verts, b2, a2, ok)
		_add(nbr, nlen, fill, verts, a2, c2, ok)
		_add(nbr, nlen, fill, verts, c2, a2, ok)
		_add(nbr, nlen, fill, verts, b2, c2, ok)
		_add(nbr, nlen, fill, verts, c2, b2, ok)
	for p in range(0, weld.size(), 2):
		var u := int(weld[p])
		var w := int(weld[p + 1])
		if wn[u].dot(wn[w]) < gate:
			continue
		for _i in [0]:
			var au := fill[u]
			fill[u] = au + 1
			nbr[au] = w
			nlen[au] = 0.0
			var aw := fill[w]
			fill[w] = aw + 1
			nbr[aw] = u
			nlen[aw] = 0.0
	var dist := PackedFloat32Array()
	dist.resize(nv)
	dist.fill(1e38)
	var hd := PackedFloat32Array()
	var hv := PackedInt32Array()
	dist[src] = 0.0
	_push(hd, hv, 0.0, src)
	while hd.size() > 0:
		var top := _pop(hd, hv)
		var d0: float = top[0]
		var v: int = top[1]
		if d0 > dist[v]:
			continue
		for q in range(start[v], start[v + 1]):
			var u2 := int(nbr[q])
			var nd := d0 + float(nlen[q])
			if nd < dist[u2]:
				dist[u2] = nd
				_push(hd, hv, nd, u2)
	var mx := 0.0
	for v in nv:
		if dist[v] < 1e37:
			mx += 1.0
	return [dist[_hip_target], mx]


var _hip_target := 0


func _add(nbr: PackedInt32Array, nlen: PackedFloat32Array, fill: PackedInt32Array,
		verts: PackedVector3Array, a: int, b: int, ok: Callable) -> void:
	if not ok.call(a, b):
		return
	var at := fill[a]
	fill[a] = at + 1
	nbr[at] = b
	nlen[at] = verts[a].distance_to(verts[b])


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


func _seg(p: Vector3, a: Vector3, b: Vector3) -> float:
	var ab := b - a
	var l2 := ab.length_squared()
	if l2 < 1e-9:
		return p.distance_to(a)
	var t := clampf((p - a).dot(ab) / l2, 0.0, 1.0)
	return p.distance_to(a + ab * t)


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