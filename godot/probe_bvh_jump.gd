extends SceneTree
## Prints the frames AROUND a measured worst jump, so a real fast swing can be
## told apart from a capture glitch.
##
## The distinction matters because the two get different fixes:
##   real fast motion  -> the clip is fine, the audit threshold was wrong
##   capture glitch    -> the sample must be repaired, or every playthrough
##                        shows a visible pop at that instant
##
## A glitch is a value that disagrees with BOTH of its neighbours while the
## neighbours agree with each other, and that disagreement lasts 1-2 frames.
## A fast swing ramps and comes back down over many frames.

const BVHLoaderClass = preload("res://scripts/bvh_loader.gd")
const BVHRetargetClass = preload("res://scripts/bvh_retarget.gd")
const DIRECTORY := "res://downloads_test/bvh_batch/"

## clip, source joint, time (s) of the worst frame reported by the batch audit
const CASES := [
	["80_14.bvh", "RightForeArm", 12.192],
	["18_10.bvh", "LeftForeArm", 13.775],
	["80_48.bvh", "LeftForeArm", 5.942],
	["19_08.bvh", "LeftHand", 1.350],
	["138_14.bvh", "LeftForeArm", 3.467],
]

var _done := false

func _process(_d: float) -> bool:
	if _done:
		return true
	_done = true
	_run()
	return true

func _run() -> void:
	for case in CASES:
		var file: String = case[0]
		var joint_name: String = case[1]
		var t_worst: float = case[2]
		var clip = BVHLoaderClass.load_from_file(DIRECTORY + file)
		if clip == null:
			print(file, " failed to load")
			continue
		var ji := int(clip.joint_map.get(joint_name, -1))
		if ji < 0:
			print(file, ": no joint ", joint_name)
			continue
		var dt: float = float(clip.frame_time)
		var centre := int(round(t_worst / dt))
		print("\n=== %s  %s  dt=%.5f s  centre frame %d ===" % [file, joint_name, dt, centre])
		var prev_q: Quaternion = Quaternion.IDENTITY
		var have_prev := false
		for i in range(maxi(0, centre - 6), mini(clip.motion_data.size(), centre + 7)):
			var lt: Transform3D = clip.sample_joint_local_transform(ji, dt * float(i))
			var q := lt.basis.get_rotation_quaternion().normalized()
			var d_local := 0.0
			if have_prev:
				d_local = _deg(prev_q.inverse() * q)
			prev_q = q
			have_prev = true
			# Global delta of this joint's chain, which is what the retarget uses.
			var g := _global_at(clip, ji, dt * float(i))
			var gq := g.basis.get_rotation_quaternion().normalized()
			var d_global := 0.0
			if i > 0:
				var g0 := _global_at(clip, ji, dt * float(i - 1))
				d_global = _deg(g0.basis.get_rotation_quaternion().normalized().inverse() * gq)
			print("  f%-5d %s  local d=%6.2f  global d=%6.2f" % [
				i, str(lt.basis.get_euler() * 180.0 / PI), d_local, d_global])

		# Where does the global jump actually come from? Walk the chain from the
		# root and print each joint's own local and accumulated-global delta
		# across the bad frame. The joint whose LOCAL delta is the spike is the
		# one a repair has to touch; a large global delta with a small local one
		# means the parent is the culprit.
		print("  -- chain at frame %d --" % centre)
		var chain: Array[int] = []
		var cur := ji
		while cur >= 0:
			chain.push_front(cur)
			cur = clip.joints[cur].parent_index
		for c in chain:
			var l0: Transform3D = clip.sample_joint_local_transform(c, dt * float(centre - 1))
			var l1: Transform3D = clip.sample_joint_local_transform(c, dt * float(centre))
			var g0 := _global_at(clip, c, dt * float(centre - 1))
			var g1 := _global_at(clip, c, dt * float(centre))
			var dl := _deg(l0.basis.get_rotation_quaternion().normalized().inverse()
				* l1.basis.get_rotation_quaternion().normalized())
			var dg := _deg(g0.basis.get_rotation_quaternion().normalized().inverse()
				* g1.basis.get_rotation_quaternion().normalized())
			var pos_jump := l1.origin.distance_to(l0.origin)
			print("     %-16s local d=%7.2f  global d=%7.2f  offset move=%.4f m" % [
				clip.joints[c].name, dl, dg, pos_jump])
	quit(0)

func _global_at(clip, ji: int, t: float) -> Transform3D:
	var acc := Transform3D.IDENTITY
	var chain: Array[int] = []
	var cur := ji
	while cur >= 0:
		chain.push_front(cur)
		cur = clip.joints[cur].parent_index
	for c in chain:
		acc = acc * clip.sample_joint_local_transform(c, t)
	return acc

func _deg(q: Quaternion) -> float:
	var qq := q
	if qq.w < 0.0:
		qq = Quaternion(-qq.x, -qq.y, -qq.z, -qq.w)
	return rad_to_deg(2.0 * acos(clampf(qq.w, -1.0, 1.0)))