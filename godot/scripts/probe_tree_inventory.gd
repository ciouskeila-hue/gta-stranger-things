extends SceneTree
## Measure every tree GLB: world-space size and whether the leaves resolve to a
## texture that actually has an alpha channel.
##
## The first forest used fir_tree.glb / tree_broad.glb, whose foliage atlases are
## PNG colortype 2 - RGB with no alpha - so the MASK materials cut nothing and
## the trees rendered as bare sticks. The web build also shipped twelve smaller
## trees whose leaves are 512x512 RGBA. This reports sizes so they can be wired
## in at the right scale, and re-checks alpha so that claim is verified in the
## renderer rather than trusted from the file header.

const DIR := "res://assets/trees"
const SKIP := ["fir_tree", "tree_broad"]


func _initialize() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path("res://shots/trees"))
	var names: Array[String] = []
	var d := DirAccess.open(DIR)
	d.list_dir_begin()
	var f := d.get_next()
	while f != "":
		if f.ends_with(".glb") and not SKIP.has(f.get_basename()):
			names.append(f.get_basename())
		f = d.get_next()
	names.sort()

	for nm in names:
		var ps: PackedScene = load(DIR.path_join(nm + ".glb"))
		if ps == null:
			print("%-20s LOAD FAILED" % nm)
			continue
		var inst := ps.instantiate()
		root.add_child(inst)
		await process_frame
		var box := _aabb(inst)
		var sz := box.size
		var alpha_info := ""
		var stack: Array[Node] = [inst]
		while not stack.is_empty():
			var cur: Node = stack.pop_back()
			if cur is MeshInstance3D and (cur as MeshInstance3D).mesh != null:
				var m: Mesh = (cur as MeshInstance3D).mesh
				for si in m.get_surface_count():
					var mat := m.surface_get_material(si)
					if not (mat is StandardMaterial3D):
						continue
					var sm := mat as StandardMaterial3D
					if sm.transparency == BaseMaterial3D.TRANSPARENCY_DISABLED:
						continue
					var tex := sm.albedo_texture
					if tex == null:
						alpha_info += " [%s: no tex]" % sm.resource_name
						continue
					var img := tex.get_image()
					if img == null:
						alpha_info += " [%s: no img]" % sm.resource_name
						continue
					var rgba := Image.new()
					rgba.copy_from(img)
					if rgba.get_format() != Image.FORMAT_RGBA8:
						rgba.convert(Image.FORMAT_RGBA8)
					var clear := 0
					var total := 0
					for y in range(0, rgba.get_height(), 8):
						for x in range(0, rgba.get_width(), 8):
							if int(rgba.get_pixel(x, y).a8) < 32:
								clear += 1
							total += 1
					alpha_info += " [%s: %.0f%% clear]" % [
						sm.resource_name, 100.0 * float(clear) / maxf(1.0, float(total))]
		print("%-20s %6.2f x %6.2f x %6.2f m  tris=%-5d%s"
				% [nm, sz.x, sz.y, sz.z, _tris(inst), alpha_info])
		inst.queue_free()
		await process_frame
	print("DONE")
	quit(0)


func _aabb(n: Node) -> AABB:
	var acc := AABB()
	var have := false
	var stack: Array[Node] = [n]
	while not stack.is_empty():
		var cur: Node = stack.pop_back()
		if cur is MeshInstance3D and (cur as MeshInstance3D).mesh != null:
			var mi := cur as MeshInstance3D
			var b: AABB = mi.global_transform * mi.get_aabb()
			if not have:
				acc = b
				have = true
			else:
				acc = acc.merge(b)
		for ch in cur.get_children():
			stack.append(ch)
	return acc if have else AABB()


func _tris(n: Node) -> int:
	var t := 0
	var stack: Array[Node] = [n]
	while not stack.is_empty():
		var cur: Node = stack.pop_back()
		if cur is MeshInstance3D and (cur as MeshInstance3D).mesh != null:
			var m: Mesh = (cur as MeshInstance3D).mesh
			for si in m.get_surface_count():
				var arr := m.surface_get_arrays(si)
				var idx = arr[Mesh.ARRAY_INDEX]
				if idx != null:
					t += (idx as PackedInt32Array).size() / 3
				else:
					var vt = arr[Mesh.ARRAY_VERTEX]
					if vt != null:
						t += (vt as PackedVector3Array).size() / 3
		for ch in cur.get_children():
			stack.append(ch)
	return t