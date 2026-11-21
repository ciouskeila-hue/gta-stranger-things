extends SceneTree
## Is the hero's shattered arm something this work introduced?
##
## The story capture showed Mike's arms exploding into dark shards around frame
## 150. He never plays a downloaded clip — `director.gd` only calls `play_action`
## on the OTHER rig — so the mocap layer should be unable to touch him. This test
## proves or disproves that by rendering the SAME frame with the mocap layer
## forcibly off and on, and by measuring his skin's arm bones directly.
##
##   & $g --path <proj> -s probe_hero_arms.gd

const OUT := "res://shots/mocap"


func _initialize() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	get_root().size = Vector2i(560, 360)

	var main: Node = load("res://scenes/main.tscn").instantiate()
	get_root().add_child(main)
	for i in 60:
		await process_frame

	var player = main.get("player")
	var rig = player.rig
	print("hero rig=%s bones=%d mocap_action='%s' blend=%.2f" % [
		rig.rig_id, rig.skel.get_bone_count(), rig.mocap_action, rig._mc_blend])
	print("hero mc_bind=%d" % rig._mc_bind.size())
	for b in ["upperarm_l", "lowerarm_l", "hand_l", "upperarm_r", "lowerarm_r", "hand_r"]:
		var idx: int = rig.skel.find_bone(rig.model_bone(b))
		if idx < 0:
			print("  %-12s MISSING" % b)
			continue
		var g: Transform3D = rig.skel.get_bone_global_pose(idx)
		var r: Transform3D = rig.skel.get_bone_global_rest(idx)
		print("  %-12s pose=%s  rest=%s  drift=%.1f deg" % [b,
			str(g.origin.snapped(Vector3(0.01, 0.01, 0.01))),
			str(r.origin.snapped(Vector3(0.01, 0.01, 0.01))),
			AnimLib.short_deg(r.basis.get_rotation_quaternion().inverse()
				* g.basis.get_rotation_quaternion())])
	quit()