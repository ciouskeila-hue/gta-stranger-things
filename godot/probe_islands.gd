extends SceneTree
## How many separate shells does this mesh have, and how big is each?
##
## mike was scanned with his hands in his pockets, so the arms and the jacket may be
## one continuous surface 鈥?in which case no weight field can lift the arm without
## dragging the coat, and the asset simply cannot gesture. If instead the arms are
## their own closed shells inside the coat, a per-island reassignment fixes it.
## Nothing but the vertex/index buffer can answer that.
##
##   & $g --path <proj> -s probe_islands.gd mike_fixed

const MODELS := {
	"mike_fixed": "res://assets/people/mike_fixed.glb",
	"mikeold": "res://assets/people/mike.glb",
	"mikereal": "res://assets/people/mike_real.glb",
	"hopper": "res://assets/people/eric.glb",
	"carla": "res://assets/people/carla.glb",
	"eleven": "res://assets/people/claudia.glb",
}

var _who := "mike_fixed"


func _initialize() -> void:
	if OS.get_cmdline_user_args().size() > 0:
		_who = String(OS.get_cmdline_user_args()[0])
	await _run()
	quit()


func _run() -> void:
	var inst: Node3D = (load(String(MODELS[_who])) as PackedScene).instantiate()
	get_root().add_child(inst)
	for i in 4:
		await process_frame
	var mi := _mesh(inst)
	if mi == null:
		print("no mesh")
		quit()
		return
	var arr: Array = mi.mesh.surface_get_arrays(0)
	var verts: PackedVector3Array = arr[Mesh.ARRAY_VERTEX]
	var idx: PackedInt32Array = arr[Mesh.ARRAY_INDEX]
	var nv := verts.size()
	var uf := PackedInt32Array()
	uf.resize(nv)
	for v in nv:
		uf[v] = v
	for t in range(0, idx.size(), 3):
		_union(uf, idx[t], idx[t + 1])
		_union(uf, idx[t], idx[t + 2])
	var groups := {}
	for v in nv:
		var r := _find(uf, v)
		if not groups.has(r):
			groups[r] = PackedInt32Array()
		var g: PackedInt32Array = groups[r]
		g.append(v)
		groups[r] = g
	var sizes: Array = []
	for r in groups:
		var g: PackedInt32Array = groups[r]
		var lo := Vector3(1e9, 1e9, 1e9)
		var hi := Vector3(-1e9, -1e9, -1e9)
		var cx := 0.0
		for v in g:
			lo = lo.min(verts[v])
			hi = hi.max(verts[v])
			cx += verts[v].x
		sizes.append([g.size(), lo, hi, cx / float(g.size())])
	sizes.sort_custom(func(a, b): return int(a[0]) > int(b[0]))
	print("=== %s  verts=%d tris=%d islands=%d" % [
		_who, nv, idx.size() / 3, sizes.size()])
	for s in sizes.slice(0, 20):
		print("  %6d verts  x[%+.3f,%+.3f] y[%+.3f,%+.3f] z[%+.3f,%+.3f]  mean x %+.3f" % [
			int(s[0]), float((s[1] as Vector3).x), float((s[2] as Vector3).x),
			float((s[1] as Vector3).y), float((s[2] as Vector3).y),
			float((s[1] as Vector3).z), float((s[2] as Vector3).z), float(s[3])])
	quit()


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


func _mesh(n: Node) -> MeshInstance3D:
	if n is MeshInstance3D and n.mesh != null:
		return n
	for c in n.get_children():
		var r := _mesh(c)
		if r:
			return r
	return null
