extends SceneTree
## Third probe 鈥?the three facts that the animation code depends on:
##
##  1. What set_bone_pose_rotation does to a bone's global pose: is the
##     quaternion applied in the bone's own space, or pre-multiplied into the
##     parent's? This decides how a "rotate about the character's lateral axis"
##     delta is written.
##  2. How to get the vertex data + bind poses so a mouth can be placed from
##     head-weighted vertices.
##  3. Which rest basis each arm/jaw bone actually has, so a change-of-basis
##     table can be built at load time.

const PATH := "res://assets/people/eric.glb"


func _initialize() -> void:
	var inst: Node = load(PATH).instantiate()
	get_root().add_child(inst)
	var sk := _find_skeleton(inst)
	print("skeleton node=%s global_basis=%s" % [sk.name, sk.global_transform.basis])

	var arm := sk.find_bone("upperarm_l")
	var fore := sk.find_bone("lowerarm_l")
	var hand := sk.find_bone("hand_l")
	var jaw := sk.find_bone("jaw")
	print("indexes arm=%d fore=%d hand=%d jaw=%d" % [arm, fore, hand, jaw])

	_dump_chain(sk, arm, "rest")

	# 1a. rotate arm about its own local X
	sk.set_bone_pose_rotation(arm, Quaternion(Vector3(1, 0, 0), 0.6))
	print("\n-- after set_bone_pose_rotation(arm, +0.6 about local X)")
	print("  hand global = %s" % sk.get_bone_global_pose(hand).origin)
	sk.reset_bone_poses()

	# 1b. same rotation about the character's lateral axis, conjugated into the
	#     bone's parent frame:  q = M * dq * M^-1
	var M := _axis_map(sk, arm).get_rotation_quaternion()
	print("\n  axis map (char -> parent bone space) basis = %s" % M)
	var dq := Quaternion(Vector3(1, 0, 0), 0.6)
	sk.set_bone_pose_rotation(arm, (M * dq * M.inverse()) * sk.get_bone_pose_rotation(arm))
	print("-- after conjugated +0.6 about character X")
	print("  hand global = %s" % sk.get_bone_global_pose(hand).origin)
	sk.reset_bone_poses()

	# 1c. jaw: which axis opens the mouth?
	var hl := sk.find_bone("head")
	var head_rest := sk.get_bone_global_rest(hl)
	print("\nhead global rest basis = %s" % head_rest.basis)
	var mouth_l := sk.find_bone("mouth_l")
	var mouth_r := sk.find_bone("mouth_r")
	if mouth_l >= 0:
		print("mouth_l rest global = %s" % sk.get_bone_global_rest(mouth_l).origin)
		print("mouth_r rest global = %s" % sk.get_bone_global_rest(mouth_r).origin)
	if jaw >= 0:
		var jaw_M := _axis_map(sk, jaw).get_rotation_quaternion()
		for ax in [Vector3(1, 0, 0), Vector3(0, 1, 0), Vector3(0, 0, 1)]:
			var d := Quaternion(ax, 0.4)
			sk.set_bone_pose_rotation(jaw, (jaw_M * d * jaw_M.inverse()) * sk.get_bone_pose_rotation(jaw))
			print("  jaw +0.4 about char %s -> jaw_end global = %s" % [
				ax, sk.get_bone_global_pose(sk.find_bone("jaw_end")).origin])
			sk.reset_bone_poses()

	# 2. vertex access
	_probe_vertices(inst, sk)

	inst.free()
	quit()


func _find_skeleton(n: Node) -> Skeleton3D:
	if n is Skeleton3D:
		return n
	for c in n.get_children():
		var r := _find_skeleton(c)
		if r:
			return r
	return null


func _dump_chain(sk: Skeleton3D, arm: int, tag: String) -> void:
	print("rest basis: arm=%s" % sk.get_bone_rest(arm).basis.get_rotation_quaternion())
	for b in [arm, sk.find_bone("upperarm_twist_l"), sk.find_bone("lowerarm_l"),
			sk.find_bone("lowerarm_twist_l"), sk.find_bone("hand_l")]:
		if b >= 0:
			print("  %s  global_origin=%s" % [
				sk.get_bone_name(b), sk.get_bone_global_rest(b).origin])


## Basis mapping the character frame into a bone's parent frame, at rest.
func _axis_map(sk: Skeleton3D, b: int) -> Basis:
	var p := sk.get_bone_parent(b)
	var parent_basis := Basis()
	if p >= 0:
		parent_basis = sk.get_bone_global_rest(p).basis
	return parent_basis.inverse()


func _probe_vertices(inst: Node, sk: Skeleton3D) -> void:
	print("\n-- mesh/skin access")
	for mi in inst.find_children("*", "MeshInstance3D", true, false):
		var m := mi as MeshInstance3D
		if m.skin == null or m.mesh == null:
			continue
		print("mesh '%s' skin bind_count=%d" % [m.name, m.skin.get_bind_count()])
		var hi := sk.find_bone("head")
		var bones_idx := []
		for s in m.mesh.get_surface_count():
			var arr := m.mesh.surface_get_arrays(s)
			var bn: PackedInt32Array = arr[Mesh.ARRAY_BONES]
			var wt: PackedFloat32Array = arr[Mesh.ARRAY_WEIGHTS]
			var vs: PackedVector3Array = arr[Mesh.ARRAY_VERTEX]
			print("  surf%d verts=%d bones=%d weights=%d" % [s, vs.size(), bn.size(), wt.size()])
			if vs.size() == 0:
				continue
			# bind index -> skeleton bone
			var head_binds := {}
			for bi in m.skin.get_bind_count():
				var rel := m.skin.get_bind_bone(bi)
				var abs := rel
				if abs < 0:
					abs = 0
				var bone_name := sk.get_bone_name(abs)
				if abs == hi:
					head_binds[bi] = true
			var bb := AABB()
			var first := true
			var count := 0
			for vi in vs.size():
				var wsum := 0.0
				var has_head := false
				for k in 4:
					var bi := bn[vi * 4 + k]
					if head_binds.has(bi):
						wsum += wt[vi * 4 + k]
					if wt[vi * 4 + k] > 0.0:
						has_head = true
				if wsum < 0.5:
					continue
				var p: Vector3 = vs[vi]
				if first:
					bb = AABB(p, Vector3.ZERO)
					first = false
				else:
					bb = bb.expand(p)
				count += 1
			print("  head-weighted verts=%d box=%s" % [count, bb])
