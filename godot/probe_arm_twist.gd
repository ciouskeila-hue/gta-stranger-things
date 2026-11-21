extends SceneTree
## Why did Mike's arms twist backwards on the captured clip?
##
## Compares the world-space rest direction of the arm on Mike's rig against the
## world-space rest direction of the same arm on Joyce's rig. If one rig's arm
## points in a different quadrant at rest, `deviation = src * rest^-1` computes
## a 180-degree flip that twists the limb behind the back.
##
## This prints:
##   - the rest bone basis of upperarm and lowerarm for both rigs
##   - the world-space vector along the bone (from parent joint to child joint)
##   - the deviation that results from applying the same BVH frame to both

const BVHLoaderClass = preload("res://scripts/bvh_loader.gd")
const HumanoidClass = preload("res://scripts/humanoid.gd")
const BVHRetargetClass = preload("res://scripts/bvh_retarget.gd")

const MIKE := "res://assets/people/mike_fixed.glb"
const JOYCE := "res://assets/people/carla.glb"
const CLIP := "res://assets/anim/bvh/explain_a.bvh"

var _done := false

func _process(_d: float) -> bool:
	if _done:
		return true
	_done = true
	_run()
	return true

func _run() -> void:
	var clip = BVHLoaderClass.load_from_file(CLIP)
	var sm := _load_skel(MIKE)
	var sj := _load_skel(JOYCE)
	if clip == null or sm == null or sj == null:
		print("FAIL: could not load models or clip (sm=%s sj=%s clip=%s)" % [
			sm != null, sj != null, clip != null])
		quit(1)
		return

	var map_m := _map(sm)
	var map_j := _map(sj)
	var plan_m = BVHRetargetClass.create_plan(clip, sm, map_m)
	var plan_j = BVHRetargetClass.create_plan(clip, sj, map_j)

	print("mapped bones: mike=%d  joyce=%d" % [map_m.size(), map_j.size()])
	for side in ["Left", "Right"]:
		var slot_ua: String = side + "UpperArm"
		var slot_la: String = side + "LowerArm"
		var slot_hd: String = side + "Hand"
		print("\n--- %s arm ---" % side)
		for tag in [["mike", sm, map_m, plan_m], ["joyce", sj, map_j, plan_j]]:
			var label: String = tag[0]
			var sk: Skeleton3D = tag[1]
			var m: Dictionary = tag[2]
			var plan = tag[3]
			var bua: int = int(m.get(slot_ua, -1))
			var bla: int = int(m.get(slot_la, -1))
			var bhd: int = int(m.get(slot_hd, -1))
			if bua < 0 or bla < 0 or bhd < 0:
				print("  %s: missing slots" % label)
				continue
			var o_ua: Vector3 = sk.get_bone_global_rest(bua).origin
			var o_la: Vector3 = sk.get_bone_global_rest(bla).origin
			var o_hd: Vector3 = sk.get_bone_global_rest(bhd).origin
			var v_ua := (o_la - o_ua).normalized()
			var v_la := (o_hd - o_la).normalized()
			print("  %s rest limb dir: upperarm=(%.3f, %.3f, %.3f)  forearm=(%.3f, %.3f, %.3f)" % [
				label, v_ua.x, v_ua.y, v_ua.z, v_la.x, v_la.y, v_la.z])

			# Apply frame at t=2.0 and print where the hand lands in world space.
			var poses: Dictionary = BVHRetargetClass.global_poses(plan, 2.0)
			if poses.has(bhd):
				var p: Vector3 = (poses[bhd] as Transform3D).origin
				var rel: Vector3 = p - o_ua
				print("  %s t=2.0 hand rel to shoulder: (%.3f, %.3f, %.3f)  fwd=%.3f" % [
					label, rel.x, rel.y, rel.z, rel.z])
	quit(0)

func _map(sk: Skeleton3D) -> Dictionary:
	var res: Dictionary = HumanoidClass.resolve(sk)
	var out: Dictionary = {}
	for slot in res.keys():
		var bi := sk.find_bone(String(res[slot]))
		if bi >= 0:
			out[slot] = bi
	return out

func _load_skel(path: String) -> Skeleton3D:
	var doc := GLTFDocument.new()
	var state := GLTFState.new()
	if doc.append_from_file(path, state) != OK:
		return null
	var scene := doc.generate_scene(state)
	root.add_child(scene)
	for n in scene.find_children("*", "Skeleton3D", true, false):
		return n
	return null