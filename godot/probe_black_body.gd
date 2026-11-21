extends SceneTree
## Why does mike render as a solid black silhouette in the game?
##
## `shots/_zoom/mocapab_mike.png` shows the jacket, jeans and trainers all pitch
## black while the face, which is a separate material, is lit normally. That is the
## signature of a mesh whose NORMALS are missing or zero: every surface faces away
## from the light and only ambient survives.
##
## `rig.gd::_repair_skin_weights` rebuilds the ArrayMesh from
## `surface_get_arrays(0)` and re-adds every OTHER surface from
## `surface_get_arrays(s)`. So the question is answerable directly, on the mesh the
## rig actually ends up with:
##
##   - does surface 0 have ARRAY_NORMAL, and what is its length?
##   - are the normals non-zero, and do they point outwards?
##   - what material is on each surface, and is it a StandardMaterial3D?
##
##   & $g --path <proj> -s probe_black_body.gd [rig_id]

const OUT := "res://shots/black"

var _who := "mike_fixed"


func _initialize() -> void:
	var a := OS.get_cmdline_user_args()
	if a.size() > 0:
		_who = String(a[0])
	await _run()
	quit()


func _run() -> void:
	var inst: Node3D = (load("res://scenes/main.tscn") as PackedScene).instantiate()
	get_root().add_child(inst)
	for i in 40:
		await process_frame
	inst.set_process(false)
	if String(inst.player.rig.rig_id) != _who:
		inst.call("_swap_hero", _who)
		for i in 12:
			await process_frame
	var rig: Node3D = inst.player.rig
	var meshes: Array = []
	_collect(rig, meshes)
	print("=== rig %s : %d skinned meshes" % [_who, meshes.size()])
	for mi in meshes:
		var m: MeshInstance3D = mi
		if m.mesh == null:
			continue
		print("  node %s  surfaces=%d  skin=%s" % [
			String(m.name), m.mesh.get_surface_count(),
			"yes" if m.skin != null else "no"])
		for s in m.mesh.get_surface_count():
			var arr: Array = m.mesh.surface_get_arrays(s)
			var nrm = arr[Mesh.ARRAY_NORMAL]
			var nv = (arr[Mesh.ARRAY_VERTEX] as PackedVector3Array).size()
			var ok := 0
			var zero := 0
			var inward := 0
			var vv: PackedVector3Array = arr[Mesh.ARRAY_VERTEX]
			var avg := 0.0
			if nrm != null and (nrm as PackedVector3Array).size() == nv:
				for i in nv:
					var nn: Vector3 = (nrm as PackedVector3Array)[i]
					var l := nn.length()
					avg += l
					if l < 1e-5:
						zero += 1
					else:
						# outward test: a rough reference is the vector from the body
						# axis to the vertex
						var out := Vector3(vv[i].x, 0, vv[i].z)
						if out.length() > 1e-4 and nn.dot(out.normalized()) < -0.2:
							inward += 1
						ok += 1
			var mat = m.mesh.surface_get_material(s)
			print("    surf %d  verts=%d  normals=%s  len=%d  zero=%d  inward=%d  avg|n|=%.3f  mat=%s" % [
				s, nv, "null" if nrm == null else "ok",
				0 if nrm == null else (nrm as PackedVector3Array).size(),
				zero, inward, avg / maxf(float(nv), 1.0),
				"null" if mat == null else String(mat.get_class())])
			if mat != null and mat is BaseMaterial3D:
				var bm := mat as BaseMaterial3D
				print("      albedo=%s shade=%s cull=%s vcol=%s" % [
					bm.albedo_color, bm.shading_mode, bm.cull_mode,
					bm.vertex_color_use_as_albedo])
	quit()


func _collect(n: Node, out: Array) -> void:
	if n is MeshInstance3D and (n as MeshInstance3D).skin != null:
		out.append(n)
	for c in n.get_children():
		_collect(c, out)