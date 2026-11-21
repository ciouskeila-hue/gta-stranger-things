extends SceneTree
## How wide are the cracks?
##
## `shots/_zoom/zoom_jacket.png` shows white jagged pinpricks all over mike's black
## jacket and jeans, and a vertical white line down the thigh. On a dark garment the
## only way to get white is to see past it, so the hypothesis is that the mesh is not
## watertight: the exporter split it into 1082 snippets, and the snippets only
## APPROXIMATELY share their boundary vertices. Where two snippets are offset, the
## gap is one pixel wide and shows the sky.
##
## That is measurable without rendering anything:
##
##   for every vertex, find the nearest vertex it is NOT joined to by a triangle
##   edge (nor by a position weld), and report that distance.
##
## A watertight mesh gives values around the local edge length for genuine
## feature boundaries only; a cracked one gives a large population at 1-5 mm, which
## at this camera distance is exactly a one-pixel slit.
##
##   & $g --path <proj> -s probe_cracks.gd [model] [weld_eps]

const MODELS := {
	"mike_fixed": "res://assets/people/mike_fixed.glb",
	"hopper": "res://assets/people/eric.glb",
	"carla": "res://assets/people/carla.glb",
	"eleven": "res://assets/people/claudia.glb",
}

var _who := "mike_fixed"
var _eps := 1e-4


func _initialize() -> void:
	var a := OS.get_cmdline_user_args()
	if a.size() > 0:
		_who = String(a[0])
	if a.size() > 1:
		_eps = float(String(a[1]))
	await _run()
	quit()


func _run() -> void:
	var inst: Node3D = (load(String(MODELS[_who])) as PackedScene).instantiate()
	get_root().add_child(inst)
	for i in 4:
		await process_frame
	var mi := _mesh(inst)
	var arr: Array = mi.mesh.surface_get_arrays(0)
	var verts: PackedVector3Array = arr[Mesh.ARRAY_VERTEX]
	var idx: PackedInt32Array = arr[Mesh.ARRAY_INDEX]
	var nv := verts.size()
	# joined set: triangle edges plus position welds
	var joined := {}
	for t in range(0, idx.size(), 3):
		var v0 := int(idx[t])
		var v1 := int(idx[t + 1])
		var v2 := int(idx[t + 2])
		joined[v0 * nv + v1] = true
		joined[v0 * nv + v2] = true
		joined[v1 * nv + v0] = true
		joined[v1 * nv + v2] = true
		joined[v2 * nv + v0] = true
		joined[v2 * nv + v1] = true
	# a pair is "joined" if either index-adjacent or coincident to eps
	var coincident := {}
	var inv := 1.0 / maxf(_eps, 1e-6)
	var grid := {}
	for v in nv:
		var key := Vector3i(int(floor(verts[v].x * inv)), int(floor(verts[v].y * inv)),
			int(floor(verts[v].z * inv)))
		if not grid.has(key):
			grid[key] = PackedInt32Array()
		var cell: PackedInt32Array = grid[key]
		cell.append(v)
		grid[key] = cell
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
						if u == v:
							continue
						if p.distance_squared_to(verts[u]) <= _eps * _eps:
							coincident[v * nv + u] = true
	# nearest unjoined vertex, searched in expanding shells around each vertex
	var far := 0.05
	var finv := 1.0 / far
	var fgrid := {}
	for v in nv:
		var key := Vector3i(int(floor(verts[v].x * finv)), int(floor(verts[v].y * finv)),
			int(floor(verts[v].z * finv)))
		if not fgrid.has(key):
			fgrid[key] = PackedInt32Array()
		var cell2: PackedInt32Array = fgrid[key]
		cell2.append(v)
		fgrid[key] = cell2
	var hist := PackedInt32Array()
	hist.resize(11)   # 0..0.5mm, then 1mm bins to 5mm, then >5mm
	var samples: Array = []
	for v in nv:
		var p := verts[v]
		var key := Vector3i(int(floor(p.x * finv)), int(floor(p.y * finv)),
			int(floor(p.z * finv)))
		var best := 1e9
		for dx in [-1, 0, 1]:
			for dy in [-1, 0, 1]:
				for dz in [-1, 0, 1]:
					var nk := Vector3i(key.x + dx, key.y + dy, key.z + dz)
					if not fgrid.has(nk):
						continue
					for u in (fgrid[nk] as PackedInt32Array):
						if u == v:
							continue
						if joined.has(v * nv + u) or coincident.has(v * nv + u):
							continue
						var d := p.distance_to(verts[u])
						if d < best:
							best = d
		var mm := best * 1000.0
		var bin := 0
		if mm < 0.5:
			bin = 0
		elif mm >= 5.0:
			bin = 10
		else:
			bin = 1 + int(mm / 0.5)
		hist[clampi(bin, 0, 10)] += 1
		if samples.size() < 8 and mm > 0.5 and mm < 8.0:
			var u := vgap_nearest(v, p, verts, joined, coincident, nv, fgrid, finv)
			samples.append([mm, p, verts[u]])
	var labels := ["<0.5mm", "0.5-1", "1-1.5", "1.5-2", "2-2.5", "2.5-3", "3-3.5",
		"3.5-4", "4-4.5", "4.5-5", ">5mm"]
	print("=== %s  verts=%d  crack width (nearest vertex NOT joined by edge/weld)" % [
		_who, nv])
	for i in 11:
		print("  %-8s %6d" % [labels[i], hist[i]])
	var tot := 0
	for i in 1:
		tot += hist[i]
	print("  vertices whose nearest unjoined neighbour is >1mm away: %d" %
		(hist[2] + hist[3] + hist[4] + hist[5] + hist[6] + hist[7] + hist[8]
			+ hist[9] + hist[10]))
	quit()


func vgap_nearest(v: int, p: Vector3, verts: PackedVector3Array, joined: Dictionary,
		coincident: Dictionary, nv: int, fgrid: Dictionary, finv: float) -> int:
	var key := Vector3i(int(floor(p.x * finv)), int(floor(p.y * finv)),
		int(floor(p.z * finv)))
	var best := 1e9
	var bu := v
	for dx in [-2, -1, 0, 1, 2]:
		for dy in [-2, -1, 0, 1, 2]:
			for dz in [-2, -1, 0, 1, 2]:
				var nk := Vector3i(key.x + dx, key.y + dy, key.z + dz)
				if not fgrid.has(nk):
					continue
				for u in (fgrid[nk] as PackedInt32Array):
					if u == v:
						continue
					if joined.has(v * nv + u) or coincident.has(v * nv + u):
						continue
					var d := p.distance_to(verts[u])
					if d < best:
						best = d
						bu = u
	return bu


func _mesh(n: Node) -> MeshInstance3D:
	if n is MeshInstance3D and n.skin != null:
		return n
	for c in n.get_children():
		var r := _mesh(c)
		if r:
			return r
	return null