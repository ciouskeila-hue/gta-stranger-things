extends SceneTree
## Compose order in Godot is bone_global = parent_global * rest_local * pose,
## so the conjugation that turns a world-axis delta D into a pose is
## q = R_b^-1 * D * R_b with R_b the bone's global REST basis. That is the
## inverse of the expression the browser build used (three.js stores the child
## quaternion in the parent frame, so it was R_parent * D * R_parent^-1 there).
##
## This probe applies a known world rotation both ways and reports the hand
## displacement, so the port picks the form the geometry agrees with:
## R_z(+45°) on the LEFT arm must raise the hand (left arm points +X).

const PATH := "res://assets/people/eric.glb"


func _initialize() -> void:
	var inst: Node = load(PATH).instantiate()
	get_root().add_child(inst)
	await process_frame
	var sk := _find(inst)
	var arm := sk.find_bone("upperarm_l")
	var hand := sk.find_bone("hand_l")
	var p := sk.get_bone_parent(arm)
	var rb := sk.get_bone_global_rest(arm).basis.get_rotation_quaternion()
	var rp := Basis().get_rotation_quaternion()
	if p >= 0:
		rp = sk.get_bone_global_rest(p).basis.get_rotation_quaternion()
	print("parent bone = %s rest_rot=%s" % [sk.get_bone_name(p) if p >= 0 else "-", rp])
	print("bone rest_rot = %s" % rb)
	var rest := sk.get_bone_global_pose(hand).origin
	print("rest hand = %s" % rest)

	for label in ["R_b * D * R_b^-1", "R_b^-1 * D * R_b", "R_p * D * R_p^-1", "R_p^-1 * D * R_p"]:
		for ax in [["Z+45", Vector3(0, 0, 1)], ["X+45", Vector3(1, 0, 0)], ["X-45", Vector3(-1, 0, 0)]]:
			var d := Quaternion(ax[1], deg_to_rad(45))
			var q: Quaternion
			match label:
				"R_b * D * R_b^-1": q = rb * d * rb.inverse()
				"R_b^-1 * D * R_b": q = rb.inverse() * d * rb
				"R_p * D * R_p^-1": q = rp * d * rp.inverse()
				_: q = rp.inverse() * d * rp
			sk.set_bone_pose_rotation(arm, q)
			sk.force_update_all_bone_transforms()
			var h := sk.get_bone_global_pose(hand).origin
			var rel := (h - sk.get_bone_global_pose(arm).origin).normalized()
			print("  %-16s %s hand=%s dir=%s" % [label, ax[0], h, rel])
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