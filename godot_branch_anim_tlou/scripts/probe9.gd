extends SceneTree
## Brute-force the pose composition law instead of deriving it.
##
## For every candidate conjugation basis and direction, set a 40° delta about a
## known world axis and measure the bone's actual world rotation. Whichever form
## reproduces exactly 40° about that axis — on every bone, not just the ones
## whose rest basis happens to be aligned — is the law the animation code uses.
##
## Also prints the quaternion length of the measured delta, which catches the
## case where a non-unit basis silently skews the angle.

const PATH := "res://assets/people/eric.glb"
const BONES := ["spine_01", "neck", "head", "jaw", "upperarm_l", "upperarm_r",
	"lowerarm_l", "upperleg_l", "hand_l"]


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
		var Rg := sk.get_bone_global_rest(b).basis
		var Rl := sk.get_bone_rest(b).basis
		var Rp := Basis()
		if p >= 0:
			Rp = sk.get_bone_global_rest(p).basis

		var cands := {
			"Rg*D*Rg^-1": [Rg, Rg.inverse()],
			"Rg^-1*D*Rg": [Rg.inverse(), Rg],
			"Rl*D*Rl^-1": [Rl, Rl.inverse()],
			"Rl^-1*D*Rl": [Rl.inverse(), Rl],
			"Rp*D*Rp^-1": [Rp, Rp.inverse()],
			"Rp^-1*D*Rp": [Rp.inverse(), Rp],
			"(RpRl)^-1*D*(RpRl)": [(Rp * Rl).inverse(), Rp * Rl],
		}
		var before := sk.get_bone_global_pose(b).basis
		var rows: Array = []
		for label in cands.keys():
			var pair: Array = cands[label]
			var q := _skew(pair[0], Quaternion(Vector3(0, 0, 1), deg_to_rad(40)), pair[1])
			sk.set_bone_pose_rotation(b, q)
			sk.force_update_all_bone_transforms()
			var after := sk.get_bone_global_pose(b).basis
			var dq := Quaternion(after * before.inverse())
			var ang := rad_to_deg(2.0 * acos(clampf(absf(dq.w), 0.0, 1.0)))
			var axn := Vector3(dq.x, dq.y, dq.z)
			if dq.w < 0:
				axn = -axn
			var axis := axn.normalized() if axn.length() > 0.0001 else Vector3.ZERO
			var err := absf(ang - 40.0)
			rows.append("%-22s ang=%5.1f err=%4.1f axis=%s |q|=%.3f" % [
				label, ang, err,
				Vector3(snappedf(axis.x, 0.01), snappedf(axis.y, 0.01), snappedf(axis.z, 0.01)),
				dq.length()])
			sk.reset_bone_poses()
			sk.force_update_all_bone_transforms()
		print("\n%s (parent %s)" % [bn, sk.get_bone_name(p) if p >= 0 else "-"])
		for r in rows:
			print("   ", r)
	quit()


## q = A * D * B  with the basis halves converted to quaternions.
func _skew(a: Basis, d: Quaternion, b: Basis) -> Quaternion:
	return a.get_rotation_quaternion() * d * b.get_rotation_quaternion()


func _find(n: Node) -> Skeleton3D:
	if n is Skeleton3D:
		return n
	for c in n.get_children():
		var r := _find(c)
		if r:
			return r
	return null