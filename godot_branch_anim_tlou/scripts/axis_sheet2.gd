extends SceneTree
## Numeric axis map for the crowd rigs (eric/claudia/carla), which share one
## skeleton. For each bone and each local axis, print where the far end of the
## chain lands, so rig.gd can map semantic terms (raise / swing / twist) onto
## raw local eulers with the right signs for left and right sides.
##
## Reference: the character faces +Z. So for the LEFT arm (rest hand at x=+0.53)
##   +Z  hand -> z +0.40   = swings FORWARD
##   -X  hand -> y +0.76   = RAISES
## and the mirror is checked below rather than assumed.

const MODELS := ["res://assets/people/eric.glb", "res://assets/people/claudia.glb",
	"res://assets/people/mike_real.glb"]

const CASES := [
	["upperarm_l", "hand_l"], ["upperarm_r", "hand_r"],
	["lowerarm_l", "hand_l"], ["lowerarm_r", "hand_r"],
	["upperleg_l", "foot_l"], ["upperleg_r", "foot_r"],
	["lowerleg_l", "foot_l"], ["lowerleg_r", "foot_r"],
	["spine_01", "head"], ["spine_03", "head"], ["head", "head"], ["jaw", "jaw_end"],
]

const AXES := [["X", Vector3(1, 0, 0)], ["Y", Vector3(0, 1, 0)], ["Z", Vector3(0, 0, 1)]]


func _initialize() -> void:
	for path in MODELS:
		var inst: Node = load(path).instantiate()
		get_root().add_child(inst)
		await process_frame
		var sk := _find(inst)
		print("\n######## ", path)
		for cs in CASES:
			var bname: String = cs[0]
			var probe: String = cs[1]
			var b := sk.find_bone(bname)
			var p := sk.find_bone(probe)
			if b < 0 or p < 0:
				print("  (missing %s/%s)" % [bname, probe])
				continue
			var rest := sk.get_bone_global_pose(p).origin
			print("  %s -> %s rest=%s" % [bname, probe, rest])
			for ax in AXES:
				for sign in [1.0, -1.0]:
					sk.set_bone_pose_rotation(b, Quaternion(ax[1], deg_to_rad(40.0 * sign)))
					sk.force_update_all_bone_transforms()
					var h := sk.get_bone_global_pose(p).origin
					var d := h - rest
					print("      %s%+03d  d=(%+.3f %+.3f %+.3f)  |d|=%.3f" % [
						ax[0], int(40 * sign), d.x, d.y, d.z, d.length()])
					sk.reset_bone_poses()
					sk.force_update_all_bone_transforms()
		inst.queue_free()
		await process_frame
	quit()


func _find(n: Node) -> Skeleton3D:
	if n is Skeleton3D:
		return n
	for c in n.get_children():
		var r := _find(c)
		if r:
			return r
	return null