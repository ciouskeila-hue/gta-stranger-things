extends SceneTree
## Who is rotating, and does the face inherit it?
##
## `probe_jaw_zero.gd` found hopper's jaw at 106 degrees from rest with a LOCAL
## pose rotation of exactly zero. A bone whose local pose is identity can only
## differ from its rest through its PARENT — so something above the jaw is turned
## 106 degrees while standing still, and that is visible on the character.
##
## The same probe found `mouth_l` at 3.7 degrees. A 102-degree disagreement between
## two bones of the same face is the lip tear. So the question is which of them is
## on the head's chain and which is not: a lip bone that does NOT inherit the head
## turn is dragged off the mouth the moment the head moves.
##
##   & $g --path <proj> -s probe_face_chain.gd

const IDS := ["hopper", "carla", "eleven", "mike"]
const DT := 1.0 / 60.0

var _main: Node3D


func _initialize() -> void:
	await _run()
	quit()


func _run() -> void:
	_main = (load("res://scenes/main.tscn") as PackedScene).instantiate()
	get_root().add_child(_main)
	for i in 40:
		await process_frame
	_main.call("freeze_quality", 0.5, 2)
	_main.set_process(false)
	var combat = _main.get("combat")
	if combat != null:
		combat.set("weapon", null)
	for id in IDS:
		if String(_main.player.rig.rig_id) != id:
			_main.call("_swap_hero", id)
			for i in 10:
				await process_frame
		var rig: Node3D = _main.player.rig
		rig.call("stop_mocap")
		for i in 60:
			rig.call("animate", DT, 0.0, false, "")
			await process_frame
		_inspect(id, rig)
	quit()


func _inspect(id: String, rig: Node3D) -> void:
	var sk: Skeleton3D = rig.get("skel") as Skeleton3D
	print("=== %s" % id)
	for nm in ["hip", "spine_01", "spine_02", "spine_03", "neck", "head",
			"jaw", "mouth_l", "mouth_r", "eye_l"]:
		var i := sk.find_bone(nm)
		if i < 0:
			# try the model's own name through the rig's name map
			var mapped := String(rig.call("_bn", nm))
			i = sk.find_bone(mapped)
			if i < 0:
				continue
			nm = mapped
		var parent := sk.get_bone_parent(i)
		var pname := sk.get_bone_name(parent) if parent >= 0 else "-"
		var rest := sk.get_bone_global_rest(i).basis
		var now := sk.get_bone_global_pose(i).basis
		var q := (now * rest.inverse()).get_rotation_quaternion()
		var lq := sk.get_bone_pose_rotation(i)
		print("  %-12s idx %2d parent %-12s global %7.2f deg   local %7.2f deg" % [
			nm, i, pname, rad_to_deg(q.get_angle()), rad_to_deg(lq.get_angle())])
	# Where does the head's 106 degrees come from? Walk the chain upward and print
	# each bone's local pose rotation, which is the only thing animate() writes.
	var head := sk.find_bone(String(rig.call("_bn", "head")))
	if head >= 0:
		var chain: Array = []
		var i2 := head
		while i2 >= 0:
			chain.append(i2)
			i2 = sk.get_bone_parent(i2)
		chain.reverse()
		var line := "  head chain local rotations: "
		for c in chain:
			line += "%s %.1f  " % [sk.get_bone_name(int(c)),
				rad_to_deg(sk.get_bone_pose_rotation(int(c)).get_angle())]
		print(line)
	print("  jaw pivot height %.3f, head bone height %.3f (rig height %.3f)" % [
		sk.get_bone_global_rest(sk.find_bone("jaw")).origin.y
			if sk.find_bone("jaw") >= 0 else -1.0,
		sk.get_bone_global_rest(head).origin.y if head >= 0 else -1.0,
		float(rig.get("height"))])