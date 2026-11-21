extends SceneTree
## At rest the skinning is exact (0.0000 m over 11610 verts on every bind), yet the
## rig's rest frame renders the jacket blown into wings and the jeans into a web.
## The difference between the two measurements is the POSE: `get_bone_global_rest`
## ignores pose overrides, and the render does not. So some bone is left in a pose
## far from its rest even when nothing is animating. This lists them.
##
##   & $g --path <proj> -s probe_pose_leak.gd mike

const MODELS := {
	"mike": "res://assets/people/mike_fixed.glb",
	"hopper": "res://assets/people/eric.glb",
	"carla": "res://assets/people/carla.glb",
	"eleven": "res://assets/people/claudia.glb",
}

var _who := "mike"


func _initialize() -> void:
	if OS.get_cmdline_user_args().size() > 0:
		_who = String(OS.get_cmdline_user_args()[0])
	await _run()
	quit()


func _run() -> void:
	var rig: Node3D = (load("res://scripts/rig.gd") as GDScript).new()
	get_root().add_child(rig)
	if not rig.call("build", _who):
		print("build failed")
		quit()
		return
	for i in 6:
		await process_frame
	var sk: Skeleton3D = rig.get("skel")
	rig.call("stop_mocap")
	sk.reset_bone_poses()
	print("=== %s right after build + reset_bone_poses" % _who)
	_dump(sk, "build")
	# Now one IDLE frame of the rig's own animation, no gesture.
	rig.set("_talk_prev", {})
	rig.call("animate", 1.0 / 60.0, 0.0, false, "")
	print("=== %s after one idle animate() frame" % _who)
	_dump(sk, "idle")
	quit()


func _dump(sk: Skeleton3D, tag: String) -> void:
	var rows: Array = []
	for b in sk.get_bone_count():
		var pose := sk.get_bone_global_pose(b)
		var rest := sk.get_bone_global_rest(b)
		var m := rest.affine_inverse() * pose
		var q := m.basis.get_rotation_quaternion()
		var ang := rad_to_deg(q.get_angle())
		var off := m.origin.length()
		if ang > 2.0 or off > 0.01:
			rows.append([ang, off, sk.get_bone_name(b),
				sk.has_bone_global_pose_override(b)])
	rows.sort_custom(func(x, y): return float(x[0]) > float(y[0]))
	print("  bones away from rest: %d / %d" % [rows.size(), sk.get_bone_count()])
	for r in rows:
		print("    %-14s %6.1f deg  %6.3f m  override=%s" % [
			String(r[2]), float(r[0]), float(r[1]), str(r[3])])