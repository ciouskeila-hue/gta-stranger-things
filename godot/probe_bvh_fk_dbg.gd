extends SceneTree

const MODEL := "res://assets/people/mike_clean_weights.glb"
var done := false

func _initialize() -> void:
	pass

func _process(_d: float) -> bool:
	if done:
		return true
	done = true
	# In-tree now.
	_matrix("IN-TREE  no rest read", false, 0)
	_matrix("IN-TREE  rest read", true, 0)
	_matrix("IN-TREE  rest read + override api", true, 1)
	_matrix("IN-TREE  rest read, no force", true, 2)
	return true

func _matrix(label: String, read_rest: bool, mode: int) -> void:
	var skel := _mk()
	if read_rest:
		for b in range(skel.get_bone_count()):
			var _g := skel.get_bone_global_rest(b)
	var q := Quaternion(Vector3.BACK, deg_to_rad(60.0))
	if mode == 1:
		var g := skel.get_bone_global_rest(7) * Transform3D(Basis(q), Vector3.ZERO)
		skel.set_bone_global_pose_override(7, g, 1.0, true)
	else:
		skel.set_bone_pose_rotation(7, q)
	if mode != 2:
		skel.force_update_all_bone_transforms()
	# read in a way that also asks for the intermediate bones
	print(label, " -> api_rot=", skel.get_bone_pose_rotation(7),
		" hand=", skel.get_bone_global_pose(9).origin,
		" elbow=", skel.get_bone_global_pose(8).origin)
	skel.get_parent().free()

func _mk() -> Skeleton3D:
	var doc := GLTFDocument.new()
	var state := GLTFState.new()
	doc.append_from_file(MODEL, state)
	var s := doc.generate_scene(state)
	root.add_child(s)
	for n in s.find_children("*", "Skeleton3D", true, false):
		return n
	return null