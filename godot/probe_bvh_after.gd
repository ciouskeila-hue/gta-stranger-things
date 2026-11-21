extends SceneTree
## Post-repair trace: what is still discontinuous AFTER `repair_outliers` runs
## exactly the way `create_plan` runs it.
##
## The distinction this probe exists to make: a residual one-frame pop (repair
## did not converge) versus a residual broad ramp (repair succeeded and what is
## left is real fast motion). Only the first is a defect.

const BVHLoaderClass = preload("res://scripts/bvh_loader.gd")
const BVHRetargetClass = preload("res://scripts/bvh_retarget.gd")
const HumanoidClass = preload("res://scripts/humanoid.gd")
const DIRECTORY := "res://downloads_test/bvh_batch/"
const MODEL := "res://assets/people/mike_clean_weights.glb"

const CASES := [
	["80_48.bvh", "LeftArm", 713],
	["80_14.bvh", "RightArm", 1464],
	["138_14.bvh", "LeftArm", 416],
	["19_08.bvh", "LeftHand", 163],
]

var _done := false

func _process(_d: float) -> bool:
	if _done:
		return true
	_done = true
	_run()
	return true

func _run() -> void:
	var skel := _load_skeleton(MODEL)
	var res: Dictionary = HumanoidClass.resolve(skel) if skel else {}
	var map: Dictionary = {}
	for slot in res.keys():
		var bi := skel.find_bone(String(res[slot]))
		if bi >= 0:
			map[slot] = bi

	for case in CASES:
		var file: String = case[0]
		var jname: String = case[1]
		var centre: int = case[2]
		# Fresh load, then repair through the same entry point playback uses.
		var clip = BVHLoaderClass.load_from_file(DIRECTORY + file)
		var plan = BVHRetargetClass.create_plan(clip, skel, map)
		var ji := int(clip.joint_map.get(jname, -1))
		if ji < 0:
			continue
		var dt: float = float(clip.frame_time)
		print("\n=== %s %s f%d : %d frames repaired, start_skip=%.3f ===" % [
			file, jname, centre, clip.spikes_repaired, plan.start_time])
		var prev: Quaternion = Quaternion.IDENTITY
		var have := false
		var run_max := 0.0
		var run_count := 0
		for i in range(maxi(0, centre - 8), mini(clip.motion_data.size(), centre + 9)):
			var lt: Transform3D = clip.sample_joint_local_transform(ji, dt * float(i))
			var q := lt.basis.get_rotation_quaternion().normalized()
			var d := 0.0
			if have:
				d = _deg(prev.inverse() * q)
				run_max = maxf(run_max, d)
				if d > 15.0:
					run_count += 1
			prev = q
			have = true
			var row: PackedFloat32Array = clip.motion_data[i]
			var raw := PackedStringArray()
			var j = clip.joints[ji]
			for c in range(j.channels.size()):
				raw.append("%.1f" % row[j.channel_start_index + c])
			var mark := "  <<<" if d > 20.0 else ""
			print("  f%-5d raw[%s] step=%6.2f%s" % [i, ", ".join(raw), d, mark])
		print("  window: max step %.2f, frames over 15 deg: %d" % [run_max, run_count])
	quit(0)

func _load_skeleton(path: String) -> Skeleton3D:
	var doc := GLTFDocument.new()
	var state := GLTFState.new()
	if doc.append_from_file(path, state) != OK:
		return null
	var scene := doc.generate_scene(state)
	root.add_child(scene)
	for n in scene.find_children("*", "Skeleton3D", true, false):
		return n
	return null

func _deg(q: Quaternion) -> float:
	var qq := q
	if qq.w < 0.0:
		qq = Quaternion(-qq.x, -qq.y, -qq.z, -qq.w)
	return rad_to_deg(2.0 * acos(clampf(qq.w, -1.0, 1.0)))