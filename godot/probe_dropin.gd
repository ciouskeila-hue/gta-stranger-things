extends SceneTree
## Does the drop-in path work — put a foreign-named model in assets/people/custom
## under a character's id and have the game animate it?
##
## The unified-skeleton claim is only worth anything if the user can actually use
## it. So this probe copies the hopper model into `assets/people/custom/carla.glb`
## with every bone renamed to Mixamo's scheme, then builds "carla" with NO
## override argument — exactly what the game does — and checks that the result is
## the foreign file and that it animates.
##
## Cleans up after itself: the file is deleted before the process exits, so a
## run cannot leave a stray model that silently replaces a character later.

const DEST := "res://assets/people/custom/carla.scn"
const SRC := "res://assets/people/eric.glb"

const MIXAMO := {
	"thumb_01_l": "LeftHandThumb1", "thumb_02_l": "LeftHandThumb2",
	"thumb_03_l": "LeftHandThumb3",
	"index_01_l": "LeftHandIndex1", "index_02_l": "LeftHandIndex2",
	"index_03_l": "LeftHandIndex3",
	"middle_01_l": "LeftHandMiddle1", "middle_02_l": "LeftHandMiddle2",
	"middle_03_l": "LeftHandMiddle3",
	"ring_01_l": "LeftHandRing1", "ring_02_l": "LeftHandRing2",
	"ring_03_l": "LeftHandRing3",
	"pinky_01_l": "LeftHandPinky1", "pinky_02_l": "LeftHandPinky2",
	"pinky_03_l": "LeftHandPinky3",
	"thumb_01_r": "RightHandThumb1", "thumb_02_r": "RightHandThumb2",
	"thumb_03_r": "RightHandThumb3",
	"index_01_r": "RightHandIndex1", "index_02_r": "RightHandIndex2",
	"index_03_r": "RightHandIndex3",
	"middle_01_r": "RightHandMiddle1", "middle_02_r": "RightHandMiddle2",
	"middle_03_r": "RightHandMiddle3",
	"ring_01_r": "RightHandRing1", "ring_02_r": "RightHandRing2",
	"ring_03_r": "RightHandRing3",
	"pinky_01_r": "RightHandPinky1", "pinky_02_r": "RightHandPinky2",
	"pinky_03_r": "RightHandPinky3",
	"hip": "Hips", "spine_01": "Spine", "spine_02": "Spine1",
	"spine_03": "Spine2", "neck": "Neck", "head": "Head",
	"head_end": "HeadTop_End", "jaw": "Jaw", "jaw_end": "Jaw_End",
	"shoulder_l": "LeftShoulder", "upperarm_l": "LeftArm",
	"lowerarm_l": "LeftForeArm", "hand_l": "LeftHand",
	"shoulder_r": "RightShoulder", "upperarm_r": "RightArm",
	"lowerarm_r": "RightForeArm", "hand_r": "RightHand",
	"upperleg_l": "LeftUpLeg", "lowerleg_l": "LeftLeg", "foot_l": "LeftFoot",
	"ball_l": "LeftToeBase",
	"upperleg_r": "RightUpLeg", "lowerleg_r": "RightLeg", "foot_r": "RightFoot",
	"ball_r": "RightToeBase",
	"root": "Armature",
}


func _find_skel(n: Node) -> Skeleton3D:
	if n is Skeleton3D:
		return n as Skeleton3D
	for c in n.get_children():
		var r := _find_skel(c)
		if r != null:
			return r
	return null


func _rename_binds(n: Node) -> void:
	if n is MeshInstance3D and (n as MeshInstance3D).skin != null:
		var mi := n as MeshInstance3D
		var skin: Skin = mi.skin.duplicate()
		for b in skin.get_bind_count():
			var bn := String(skin.get_bind_name(b))
			if bn != "":
				skin.set_bind_name(b, String(MIXAMO.get(bn, "x_" + bn)))
		mi.skin = skin
	for c in n.get_children():
		_rename_binds(c)


func _build_foreign_copy() -> bool:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(
		"res://assets/people/custom"))
	var root: Node = (load(SRC) as PackedScene).instantiate()
	var sk := _find_skel(root)
	if sk == null:
		root.free()
		return false
	var used := {}
	for i in sk.get_bone_count():
		var old := String(sk.get_bone_name(i))
		var neu := String(MIXAMO.get(old, "x_" + old))
		while used.has(neu):
			neu += "_"
		used[neu] = true
		sk.set_bone_name(i, neu)
	_rename_binds(root)
	var packed := PackedScene.new()
	var err := packed.pack(root)
	root.free()
	if err != OK:
		return false
	# Written as a .scn: this probe's job is to prove the SEARCH PATH and the
	# mapping, not to emit glTF bytes. Both are accepted extensions, so this
	# also exercises the multi-extension branch.
	var save_err := ResourceSaver.save(packed, DEST)
	if save_err != OK:
		print("  ResourceSaver.save error=%d" % save_err)
	return save_err == OK


func _initialize() -> void:
	var made := _build_foreign_copy()
	print("drop-in file written=%s exists=%s" % [
		str(made), str(ResourceLoader.exists(DEST))])
	if not made:
		print("DROP-IN RESULT: FAIL (could not write the model)")
		quit(1)
		return

	var rig := Rig.new()
	get_root().add_child(rig)
	# Plain build("carla") — exactly the call main.gd makes. No override.
	var ok := rig.build("carla")
	var bone0 := "" if rig.skel == null else String(rig.skel.get_bone_name(0))
	var picked_foreign := bone0 == "Armature"
	print("build ok=%s bone0='%s' picked_foreign=%s height=%.3f" % [
		str(ok), bone0, str(picked_foreign), rig.height])
	print("  hand_r -> %s   height_mismatch=%.3f m" % [
		rig.model_bone("hand_r"), absf(rig.height - 1.864)])

	var sl := rig.skel
	var moves := false
	if sl != null:
		var hw := rig.bone_index("hand_r")
		rig.animate(1.0, 0.0, false)
		var a: Vector3 = sl.get_bone_global_pose(hw).origin
		for i in 40:
			rig.animate(1.0, 0.0, true)
		var b: Vector3 = sl.get_bone_global_pose(hw).origin
		moves = a.distance_to(b) > 0.03
		print("hand travel %.3f m" % a.distance_to(b))

	var pass_all: bool = made and ok and picked_foreign and moves
	print("DROP-IN RESULT: %s" % ("PASS" if pass_all else "FAIL"))

	# Leave nothing behind, and prove it is gone: a stray carla.glb in the custom
	# folder would silently replace the character on every later launch.
	rig.queue_free()
	var gone := DirAccess.remove_absolute(ProjectSettings.globalize_path(DEST))
	print("cleanup: removed=%s still_exists=%s" % [
		str(gone == OK), str(ResourceLoader.exists(DEST))])
	if ResourceLoader.exists(DEST):
		print("DROP-IN RESULT: FAIL (cleanup left the file)")
		quit(1)
		return
	quit(0 if pass_all else 1)