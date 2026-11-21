extends SceneTree
## The shotgun's world AABB came out 0.42-0.45 m WIDE while it is 1.05 m long.
## A pump shotgun is ~5 cm wide. Either the asset carries a stray part, or its
## local axes are rotated so the "length" is split across two axes.
##
## Dump every mesh node's own AABB and its transform, in the asset's own frame,
## so the wide thing can be named instead of guessed at.

const GUNS := ["shotgun", "rifle", "revolver", "pistol", "smg", "axe"]


func _initialize() -> void:
	await process_frame
	for gid in GUNS:
		var w := Weapon.new()
		get_root().add_child(w)
		if not w.DEFS.has(String(gid)):
			w.queue_free()
			continue
		w.equip(String(gid))
		if w.model == null:
			print("%s: NO ART" % gid)
			w.queue_free()
			continue
		print("=== %s  art=%s  scale=%.3f  rotY=%.3f" % [
			gid, String(w.def["art"]), w.model.scale.x, w.model.rotation.y])
		var total := AABB()
		var first := true
		var stack: Array = [w.model]
		while not stack.is_empty():
			var n: Node = stack.pop_back()
			if n is MeshInstance3D and (n as MeshInstance3D).mesh != null:
				var mi := n as MeshInstance3D
				var a: AABB = mi.get_aabb()
				# In the ROOT model's frame: node-local AABB, transformed by the
				# chain of transforms up to the model root.
				var xf: Transform3D = _to_root(mi, w.model)
				var world_aabb: AABB = xf * a
				print("   %-22s surfaces=%d aabb(size)=%s at=%s" % [
					String(mi.name), mi.mesh.get_surface_count(),
					str(a.size.snapped(Vector3.ONE * 0.001)),
					str(a.position.snapped(Vector3.ONE * 0.001))])
				print("     -> in model frame: size=%s pos=%s" % [
					str(world_aabb.size.snapped(Vector3.ONE * 0.001)),
					str(world_aabb.position.snapped(Vector3.ONE * 0.001))])
				if first:
					total = world_aabb
					first = false
				else:
					total = total.merge(world_aabb)
			for c in n.get_children():
				stack.append(c)
		print("   TOTAL model-frame AABB size=%s pos=%s" % [
			str(total.size.snapped(Vector3.ONE * 0.001)),
			str(total.position.snapped(Vector3.ONE * 0.001))])
		w.queue_free()
		await process_frame
	quit()


func _to_root(n: Node3D, root: Node3D) -> Transform3D:
	var xf := Transform3D.IDENTITY
	var cur: Node = n
	while cur != null and cur != root:
		if cur is Node3D:
			xf = (cur as Node3D).transform * xf
		cur = cur.get_parent()
	return xf