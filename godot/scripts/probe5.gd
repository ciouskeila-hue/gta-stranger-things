extends SceneTree
## Which conjugation basis turns a pose delta into a rotation about the
## character's own axes?
##
## Godot composes bone_global = parent_global * rest_local * pose, so `pose`
## acts in the space of (parent_global * rest_local) — i.e. the bone's own
## global rest basis. The browser build conjugated by the *parent*, because
## three.js stores the child quaternion directly in the parent's frame. Porting
## that expression verbatim rotates about the wrong axis; this probe measures
## both and reports which one puts the hand where "swing the arm forward" means.

const PATH := "res://assets/people/eric.glb"


func _initialize() -> void:
	var inst: Node = load(PATH).instantiate()
	get_root().add_child(inst)
	await process_frame
	var sk := _find(inst)

	var arm := sk.find_bone("upperarm_l")
	var hand := sk.find_bone("hand_l")
	print("rest hand      = %s" % sk.get_bone_global_pose(hand).origin)

	for variant in ["bone-rest", "parent-rest"]:
		for axis in [["X", Vector3(1, 0, 0)], ["Y", Vector3(0, 1, 0)], ["Z", Vector3(0, 0, 1)]]:
			var basis_q: Quaternion
			if variant == "bone-rest":
				basis_q = sk.get_bone_global_rest(arm).basis.get_rotation_quaternion()
			else:
				var p := sk.get_bone_parent(arm)
				basis_q = Basis().get_rotation_quaternion()
				if p >= 0:
					basis_q = sk.get_bone_global_rest(p).basis.get_rotation_quaternion()
			var dq := Quaternion(axis[1], deg_to_rad(45))
			var q := basis_q * dq * basis_q.inverse()
			sk.set_bone_pose_rotation(arm, q)
			sk.force_update_all_bone_transforms()
			var h := sk.get_bone_global_pose(hand).origin
			print("  %-11s about %s -> hand %s  (dx %.3f dy %.3f dz %.3f)" % [
				variant, axis[0], h, h.x - 0.529955, h.y - 1.134297, h.z - 0.094468])
			sk.reset_bone_poses()
			sk.force_update_all_bone_transforms()
	quit()


func _find(n: Node) -> Skeleton3D:
	if n is Skeleton3D:
		return n
	for c in n.get_children():
		var r := _find(c)
		if r:
			return r
	return null