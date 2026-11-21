extends SceneTree
## Is the jaw's 106-degree offset in the ASSET, or introduced by rig.gd?
##
## `probe_face_chain.gd` measured hopper's jaw 102.8 degrees away from its own
## parent chain while its local pose rotation was exactly 0.00. Everything the rig
## writes into the jaw is either identity (closed) or a small downward tilt, so a
## 102-degree disagreement has to be in the rest pose itself.
##
## This loads each GLB with NO rig code at all and prints, straight from the
## skeleton: each facial bone's rest T-pose and the local rest rotation between
## jaw and head. If the numbers here match the rig's, the asset is the source and
## rig.gd cannot be blamed; if they differ, rig.gd changed the rest.
##
##   & $g --path <proj> -s probe_jaw_raw.gd

const MODELS := {
	"hopper": "res://assets/people/eric.glb",
	"carla": "res://assets/people/carla.glb",
	"eleven": "res://assets/people/claudia.glb",
	"mike": "res://assets/people/mike_fixed.glb",
}


func _initialize() -> void:
	await _run()
	quit()


func _run() -> void:
	for id in MODELS:
		var ps := load(String(MODELS[id])) as PackedScene
		if ps == null:
			print("%s: failed to load %s" % [id, MODELS[id]])
			continue
		var inst: Node3D = ps.instantiate()
		get_root().add_child(inst)
		await process_frame
		var sk := _skel(inst)
		if sk == null:
			print("%s: no skeleton" % id)
			inst.queue_free()
			continue
		print("=== %s  bones=%d" % [id, sk.get_bone_count()])
		var names: Array = []
		for i in sk.get_bone_count():
			names.append(sk.get_bone_name(i))
		print("  names: %s" % ", ".join(names))
		var head := sk.find_bone("head")
		var jaw := sk.find_bone("jaw")
		if head < 0 or jaw < 0:
			print("  head=%d jaw=%d" % [head, jaw])
			inst.queue_free()
			await process_frame
			continue
		print("  jaw parent = %s" % sk.get_bone_name(sk.get_bone_parent(jaw)))
		var rest_h := sk.get_bone_global_rest(head)
		var rest_j := sk.get_bone_global_rest(jaw)
		var rel := (rest_h.basis.inverse() * rest_j.basis)
		var q := rel.get_rotation_quaternion()
		print("  jaw rest LOCAL basis (vs parent) angle from identity: %.2f deg" % [
			rad_to_deg(q.get_angle())])
		print("  jaw rest origin y=%.4f  head rest origin y=%.4f" % [
			rest_j.origin.y, rest_h.origin.y])
		# Each facial bone's rest direction, in rig space: which way does the bone
		# point at rest? A jaw that points UP instead of DOWN starts upside down.
		for nm in ["head", "jaw", "jaw_end", "mouth_l", "mouth_r"]:
			var i := sk.find_bone(nm)
			if i < 0:
				continue
			var t := sk.get_bone_global_rest(i)
			print("    %-9s rest y-axis %s" % [nm, _str(t.basis.y)])
		inst.queue_free()
		await process_frame
	quit()


func _skel(n: Node) -> Skeleton3D:
	if n is Skeleton3D:
		return n
	for c in n.get_children():
		var r := _skel(c)
		if r != null:
			return r
	return null


func _str(v: Vector3) -> String:
	return "(%.3f %.3f %.3f)" % [v.x, v.y, v.z]