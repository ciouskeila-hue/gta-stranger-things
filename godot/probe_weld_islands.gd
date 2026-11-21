extends SceneTree
## What is this mesh made of, really?
##
## `probe_islands.gd` reported 1082 islands on mike, which sounded like a triangle
## soup — but welding coincident vertices may merge those scraps into a handful of
## genuine garment shells. Which it is decides the whole repair strategy:
##
##   few big shells  -> assign each shell to the body part it wraps (rigid per
##                      shell), or at least use the shell boundary as a weight
##                      boundary. Nothing can tear inside a shell.
##   still a soup    -> no per-vertex or per-shell scheme can work; the asset has
##                      to be replaced.
##
## Prints each shell's size, bounding box and the bones its vertices are nearest to,
## so a shell can be identified (jeans, jacket, head, hands) from numbers.
##
##   & $g --path <proj> -s probe_weld_islands.gd [model]

const MODELS := {
	"mike_fixed": "res://assets/people/mike_fixed.glb",
	"hopper": "res://assets/people/eric.glb",
	"carla": "res://assets/people/carla.glb",
	"eleven": "res://assets/people/claudia.glb",
}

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
	var idx: PackedInt32Array = arr[Mesh.ARRAY_INDEX]
	var nv := verts.size()
	# weld pairs
	var weld := _weld_pairs(nv, verts)
	var uf := PackedInt32Array()
	uf.resize(nv)
	for v in nv:
		uf[v] = v
	for t in range(0, idx.size(), 3):
		_union(uf, int(idx[t]), int(idx[t + 1]))
		_union(uf, int(idx[t]), int(idx[t + 2]))
	for p in range(0, weld.size(), 2):
		_union(uf, int(weld[p]), int(weld[p + 1]))
	var groups := {}
	for v in nv:
		var r := _find(uf, v)
		if not groups.has(r):
			groups[r] = PackedInt32Array()
		var g: PackedInt32Array = groups[r]
		g.append(v)
		groups[r] = g
	print("=== %s verts=%d tris=%d weldpairs=%d WELDED islands=%d" % [
		_who, nv, idx.size() / 3, weld.size() / 2, groups.size()])
	# bones
	var nb := mi.skin.get_bind_count()
	var names: Array = []
	var sa := PackedVector3Array()
	var sb := PackedVector3Array()
	sa.resize(nb)
	sb.resize(nb)
	for b in nb:
		var nm := String(mi.skin.get_bind_name(b))
		names.append(nm)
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
	var rows: Array = []
	for r in groups:
		var g: PackedInt32Array = groups[r]
		var lo := Vector3(1e9, 1e9, 1e9)
		var hi := Vector3(-1e9, -1e9, -1e9)
		for v in g:
			lo = lo.min(verts[v])
			hi = hi.max(verts[v])
		# dominant bone: nearest by segment distance, over all of the shell
		var c := (lo + hi) * 0.5
		var bn := "?"
		var bd := 1e9
		for b in nb:
			var d := _seg(c, sa[b], sb[b])
			if d < bd:
				bd = d
				bn = String(names[b])
		rows.append([g.size(), lo, hi, bn])
	rows.sort_custom(func(x, y): return int(x[0]) > int(y[0]))
	for s in rows.slice(0, 24):
		var lo2: Vector3 = s[1]
		var hi2: Vector3 = s[2]
		print("  %6d verts  x[%+.3f,%+.3f] y[%+.3f,%+.3f] z[%+.3f,%+.3f]  near %s" % [
			int(s[0]), lo2.x, hi2.x, lo2.y, hi2.y, lo2.z, hi2.z, String(s[3])])
	# how many shells below the hip
	var low := 0
	for s in rows:
		if float((s[2] as Vector3).y) < 0.72:
			low += int(s[0])
	print("  shells reporting: %d of %d shown; verts in shells below y=0.72: %d" % [
		mini(24, rows.size()), rows.size(), low])
	quit()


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