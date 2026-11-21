extends SceneTree
## Where is the shotgun's model origin relative to its stock butt, its pistol
## grip, and its fore-end? The carry code places the MODEL ORIGIN at the carry
## point, so if the origin is not the pistol grip the stock ends up somewhere
## inside the hero.

func _initialize() -> void:
	for id in ["shotgun", "rifle", "revolver"]:
		var w := Weapon.new()
		get_root().add_child(w)
		w.equip(id)
		var d: Dictionary = w.def
		print("=== %s  barrel=%.3f foregrip=%.3f" % [
			id, float(d.get("barrel", 0)), float(d.get("foregrip", -1))])
		if w.model == null:
			print("   NO MODEL")
			w.queue_free()
			continue
		var aabb := _aabb(w.model, Transform3D.IDENTITY)
		print("   model AABB  pos=%s  size=%s" % [
			str(aabb.position.snapped(Vector3.ONE * 0.001)),
			str(aabb.size.snapped(Vector3.ONE * 0.001))])
		print("   so stock end at z=%.3f, muzzle end at z=%.3f, y=%.3f..%.3f" % [
			aabb.position.z, aabb.position.z + aabb.size.z,
			aabb.position.y, aabb.position.y + aabb.size.y])
		# Which mesh node names exist, in case the parts are splittable.
		_dump(w.model, 0)
		w.queue_free()
	quit()


func _aabb(n: Node, xform: Transform3D) -> AABB:
	var out := AABB()
	var started := false
	var t := xform
	if n is Node3D:
		t = xform * (n as Node3D).transform
	if n is VisualInstance3D:
		var b: AABB = (n as VisualInstance3D).get_aabb()
		var wb := t * b
		out = wb
		started = true
	for c in n.get_children():
		var cb := _aabb(c, t)
		if cb.size == Vector3.ZERO and cb.position == Vector3.ZERO:
			continue
		if not started:
			out = cb
			started = true
		else:
			out = out.merge(cb)
	return out


func _dump(n: Node, depth: int) -> void:
	if n is MeshInstance3D:
		var mi := n as MeshInstance3D
		print("   %s%s  aabb=%s" % ["  ".repeat(depth), mi.name,
			str(mi.get_aabb().position.snapped(Vector3.ONE * 0.001))
			+ " size " + str(mi.get_aabb().size.snapped(Vector3.ONE * 0.001))])
	for c in n.get_children():
		_dump(c, depth + 1)