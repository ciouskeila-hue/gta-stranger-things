extends SceneTree
## probe3 showed two things that look wrong and one that is:
##   * set_bone_pose_rotation did not move the hand  -> the cached global pose
##     is only rebuilt on a skeleton notification, so the probe has to force it
##   * head-weighted vertices came out empty          -> GLB binds are implicit:
##     get_bind_bone() returns -1 meaning "bone index == bind index"
## Both are checked here, plus which character-frame axis actually opens the jaw.

const PATH := "res://assets/people/eric.glb"


func _initialize() -> void:
	var inst: Node = load(PATH).instantiate()
	get_root().add_child(inst)
	var sk := _find_skeleton(inst)
	await process_frame

	var arm := sk.find_bone("upperarm_l")
	var hand := sk.find_bone("hand_l")
	var fore := sk.find_bone("lowerarm_l")
	print("rest hand = %s" % sk.get_bone_global_pose(hand).origin)

	var dq := Quaternion(Vector3(1, 0, 0), 0.6)
	sk.set_bone_pose_rotation(arm, dq)
	print("pose readback = %s (set %s)" % [sk.get_bone_pose_rotation(arm), dq])
	sk.force_update_all_bone_transforms()
	print("after local +0.6 X, hand = %s" % sk.get_bone_global_pose(hand).origin)
	sk.reset_bone_poses()
	sk.force_update_all_bone_transforms()

	# character-frame rotation: conjugate by the map from the character basis
	# into the bone's parent basis
	var M := _axis_map(sk, arm).get_rotation_quaternion()
	sk.set_bone_pose_rotation(arm, M * dq * M.inverse())
	sk.force_update_all_bone_transforms()
	print("after char-frame +0.6 X, hand = %s" % sk.get_bone_global_pose(hand).origin)
	sk.reset_bone_poses()
	sk.force_update_all_bone_transforms()

	for ax in [Vector3(1, 0, 0), Vector3(0, 1, 0), Vector3(0, 0, 1)]:
		var jaw := sk.find_bone("jaw")
		var jm := _axis_map(sk, jaw).get_rotation_quaternion()
		sk.set_bone_pose_rotation(jaw, jm * Quaternion(ax, 0.5) * jm.inverse())
		sk.force_update_all_bone_transforms()
		print("jaw +0.5 char %s -> jaw_end %s" % [
			ax, sk.get_bone_global_pose(sk.find_bone("jaw_end")).origin])
		sk.reset_bone_poses()
		sk.force_update_all_bone_transforms()

	# vertex access with implicit binds
	var hi := sk.find_bone("head")
	for mi in inst.find_children("*", "MeshInstance3D", true, false):
		var m := mi as MeshInstance3D
		if m.skin == null:
			continue
		print("\nmesh '%s' bind_count=%d rel_bone(0)=%d rel_bone(%d)=%d" % [
			m.name, m.skin.get_bind_count(), m.skin.get_bind_bone(0),
			hi, m.skin.get_bind_bone(hi)])
		var arr := m.mesh.surface_get_arrays(0)
		var bn: PackedInt32Array = arr[Mesh.ARRAY_BONES]
		var wt: PackedFloat32Array = arr[Mesh.ARRAY_WEIGHTS]
		var vs: PackedVector3Array = arr[Mesh.ARRAY_VERTEX]
		var bb := AABB()
		var first := true
		var count := 0
		for vi in vs.size():
			var wsum := 0.0
			for k in 4:
				if bn[vi * 4 + k] == hi:
					wsum += wt[vi * 4 + k]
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
		# and the whole body, for a height reference
		var all := AABB()
		for vi in [0, vs.size() - 1]:
			pass
		var minv := Vector3(1e9, 1e9, 1e9)
		var maxv := Vector3(-1e9, -1e9, -1e9)
		for v in vs:
			minv = minv.min(v)
			maxv = maxv.max(v)
		print("  vertex extent %s .. %s (size %s)" % [minv, maxv, maxv - minv])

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


func _axis_map(sk: Skeleton3D, b: int) -> Basis:
	var p := sk.get_bone_parent(b)
	var parent_basis := Basis()
	if p >= 0:
		parent_basis = sk.get_bone_global_rest(p).basis
	return parent_basis.inverse()