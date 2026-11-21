extends SceneTree
## Why does the same conjugation reproduce the world axis exactly on spine_01
## but not on upperarm_l? Check the one assumption behind the algebra:
## that get_bone_global_rest(b) == global_rest(parent) * get_bone_rest(b).
## Also report whether each rest basis is conformal (a pure rotation+uniform
## scale), since a sheared basis cannot be represented as a quaternion at all.

const PATH := "res://assets/people/eric.glb"


func _initialize() -> void:
	var inst: Node = load(PATH).instantiate()
	get_root().add_child(inst)
	await process_frame
	var sk := _find(inst)
	print("skeleton scale = %s" % sk.global_transform.basis.get_scale())

	for bn in ["hip", "spine_01", "neck", "head", "shoulder_l", "upperarm_l",
			"lowerarm_l", "upperarm_r", "upperleg_l", "jaw"]:
		var b := sk.find_bone(bn)
		if b < 0:
			continue
		var p := sk.get_bone_parent(b)
		var grest := sk.get_bone_global_rest(b)
		var lrest := sk.get_bone_rest(b)
		var composed := lrest
		if p >= 0:
			composed = sk.get_bone_global_rest(p) * lrest
		print("%-12s rest_scale=%s  global_rest_scale=%s  match=%s" % [
			bn, lrest.basis.get_scale(), grest.basis.get_scale(),
			"yes" if grest.is_equal_approx(composed) else "NO"])
		if not grest.is_equal_approx(composed):
			print("    global_rest.basis = %s" % grest.basis)
			print("    composed.basis    = %s" % composed.basis)

	# and confirm the pose composition law on a bone with no parent chain weirdness
	var b2 := sk.find_bone("upperarm_l")
	var d := Quaternion(Vector3(0, 0, 1), deg_to_rad(40))
	var rb := sk.get_bone_global_rest(b2).basis.get_rotation_quaternion()
	sk.set_bone_pose_rotation(b2, rb.inverse() * d * rb)
	sk.force_update_all_bone_transforms()
	var after := sk.get_bone_global_pose(b2)
	print("\nupperarm_l after conj: basis=%s scale=%s" % [
		after.basis, after.basis.get_scale()])
	print("  rest               : basis=%s scale=%s" % [
		sk.get_bone_global_rest(b2).basis, sk.get_bone_global_rest(b2).basis.get_scale()])
	quit()


func _find(n: Node) -> Skeleton3D:
	if n is Skeleton3D:
		return n
	for c in n.get_children():
		var r := _find(c)
		if r:
			return r
	return null