extends SceneTree
## The earlier probes extracted quaternions from rest bases that may carry a
## reflection (det = -1). get_rotation_quaternion() on such a basis returns
## nonsense, which is why the same formula reproduced the world axis on spine_01
## and produced 75-degree garbage on upperarm_l.
##
## Do the algebra in Basis space instead: Rb^-1 * D * Rb always has det +1, so
## it can be converted to a quaternion safely at the very end. This probe
## checks every candidate form by comparing the resulting world delta with the
## requested one, and reports the det of each rest basis so the corruption is
## visible rather than silent.

const PATH := "res://assets/people/eric.glb"
const BONES := ["spine_01", "neck", "head", "jaw", "shoulder_l", "upperarm_l",
	"lowerarm_l", "upperarm_r", "upperleg_l", "lowerleg_l", "hand_l", "foot_l"]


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
		var Rb := sk.get_bone_global_rest(b).basis
		var Rp := Basis()
		if p >= 0:
			Rp = sk.get_bone_global_rest(p).basis
		var Rl := Rp.inverse() * Rb
		print("\n%s parent=%s det(Rb)=%.2f det(Rp)=%.2f" % [
			bn, sk.get_bone_name(p) if p >= 0 else "-",
			Rb.determinant(), Rp.determinant()])

		var before := sk.get_bone_global_pose(b).basis
		var D := Basis(Vector3(0, 0, 1), deg_to_rad(40))
		for label in ["Rb^-1 D Rb", "Rb D Rb^-1", "Rl^-1 D Rl", "Rp^-1 D Rp"]:
			var q_basis: Basis
			match label:
				"Rb^-1 D Rb": q_basis = Rb.inverse() * D * Rb
				"Rb D Rb^-1": q_basis = Rb * D * Rb.inverse()
				"Rl^-1 D Rl": q_basis = Rl.inverse() * D * Rl
				_: q_basis = Rp.inverse() * D * Rp
			sk.set_bone_pose_rotation(b, q_basis.get_rotation_quaternion())
			sk.force_update_all_bone_transforms()
			var after := sk.get_bone_global_pose(b).basis
			var err := _delta_angle(after * before.inverse(), D)
			print("   %-12s world_delta error = %6.2f deg" % [label, err])
			sk.reset_bone_poses()
			sk.force_update_all_bone_transforms()
	quit()


func _delta_angle(actual: Basis, wanted: Basis) -> float:
	var diff := actual * wanted.inverse()
	var tr := diff.x.x + diff.y.y + diff.z.z
	var c := clampf((tr - 1.0) * 0.5, -1.0, 1.0)
	return rad_to_deg(acos(c))


func _find(n: Node) -> Skeleton3D:
	if n is Skeleton3D:
		return n
	for c in n.get_children():
		var r := _find(c)
		if r:
			return r
	return null