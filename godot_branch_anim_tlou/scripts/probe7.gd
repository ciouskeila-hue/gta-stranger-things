extends SceneTree
## Definitive test: apply a pose delta, then measure the WORLD-space rotation
## the bone actually underwent (global_after * global_before^-1) and print it
## as axis + angle.
##
## The intended semantics are "rotate about an axis of the character's own
## frame". With the character at identity yaw and facing +Z, that means:
##   delta X -> world X, delta Y -> world Y, delta Z -> world Z.
## Whichever conjugation reproduces that is the one the port must use.

const PATH := "res://assets/people/eric.glb"
const BONES := ["upperarm_l", "upperarm_r", "head", "jaw", "upperleg_l", "spine_01"]


func _initialize() -> void:
	var inst: Node = load(PATH).instantiate()
	get_root().add_child(inst)
	await process_frame
	var sk := _find(inst)

	for bn in BONES:
		var b := sk.find_bone(bn)
		if b < 0:
			continue
		var p := sk.get_bone_parent(b)
		var rb := sk.get_bone_global_rest(b).basis.get_rotation_quaternion()
		var rp := Basis().get_rotation_quaternion()
		if p >= 0:
			rp = sk.get_bone_global_rest(p).basis.get_rotation_quaternion()
		var before := sk.get_bone_global_pose(b).basis.get_rotation_quaternion()
		print("\n%s  parent=%s" % [bn, sk.get_bone_name(p) if p >= 0 else "-"])

		for form in ["B*D*B^-1", "B^-1*D*B", "P*D*P^-1", "P^-1*D*P", "D (raw)"]:
			for ax in ["X", "Y", "Z"]:
				var axis: Vector3 = {"X": Vector3(1, 0, 0), "Y": Vector3(0, 1, 0), "Z": Vector3(0, 0, 1)}[ax]
				var d := Quaternion(axis, deg_to_rad(40))
				var q: Quaternion
				match form:
					"B*D*B^-1": q = rb * d * rb.inverse()
					"B^-1*D*B": q = rb.inverse() * d * rb
					"P*D*P^-1": q = rp * d * rp.inverse()
					"P^-1*D*P": q = rp.inverse() * d * rp
					_: q = d
				sk.set_bone_pose_rotation(b, q)
				sk.force_update_all_bone_transforms()
				var after := sk.get_bone_global_pose(b).basis.get_rotation_quaternion()
				var world_delta := after * before.inverse()
				var aa := _axis_angle(world_delta)
				print("   %-10s d%s world_delta axis=%s angle=%6.1f deg" % [
					form, ax, aa[0], aa[1]])
				sk.reset_bone_poses()
				sk.force_update_all_bone_transforms()
	quit()


func _axis_angle(q: Quaternion) -> Array:
	var ang := 2.0 * acos(clampf(q.w, -1.0, 1.0))
	var s := sqrt(maxf(0.0000001, 1.0 - q.w * q.w))
	var ax := Vector3(q.x, q.y, q.z) / s
	if ang > PI:
		ang = TAU - ang
		ax = -ax
	# fold to +Y hemisphere for readability
	return [Vector3(snappedf(ax.x, 0.01), snappedf(ax.y, 0.01), snappedf(ax.z, 0.01)),
		rad_to_deg(ang)]


func _find(n: Node) -> Skeleton3D:
	if n is Skeleton3D:
		return n
	for c in n.get_children():
		var r := _find(c)
		if r:
			return r
	return null