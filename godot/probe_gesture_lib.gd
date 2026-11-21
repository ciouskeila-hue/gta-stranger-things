extends SceneTree
## Do the new gestures actually MOVE, and do they move DIFFERENTLY?
##
## A gesture library is easy to declare in a `match` and easy to get wrong: two
## branches can produce the same targets, a branch can be unreachable, or every
## hand can end up parked on the same spot. This plays each style on each rig and
## measures, per frame:
##   - hand travel from the first to the last frame (does it animate at all)
##   - the hand's spread across the style's own frames (is it a still pose)
##   - the elbow angle, which is where a bad target shows up as a locked arm
## Then it renders a contact sheet so the poses can be looked at.
##
##   & $g --path <proj> -s probe_gesture_lib.gd

const IDS := ["mike", "hopper", "eleven", "carla"]
const STYLES := ["explain", "command", "small", "point", "shrug", "count",
	"wave", "think", "open", "cross", "sweep", "emphasize", "dismiss",
	"beckon", "nervous", "nod", "listen"]
const DT := 1.0 / 60.0
const OUT := "res://shots/gestures"

var _main: Node3D


func _initialize() -> void:
	await _run()
	quit()


func _run() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	var vp := SubViewport.new()
	vp.size = Vector2i(300, 460)
	vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	vp.own_world_3d = true
	get_root().add_child(vp)
	_main = (load("res://scenes/main.tscn") as PackedScene).instantiate()
	vp.add_child(_main)
	for i in 40:
		await process_frame
	_main.call("freeze_quality", 0.9, 2)
	_main.set_process(false)
	var combat = _main.get("combat")
	if combat != null:
		combat.set("weapon", null)
	var hud = _main.get("hud")
	if hud != null:
		hud.visible = false
	var cam: Camera3D = _main.get("camera") as Camera3D
	cam.set_meta("locked", true)
	cam.fov = 38.0
	cam.near = 0.02
	for id in IDS:
		if String(_main.player.rig.rig_id) != id:
			_main.call("_swap_hero", id)
			for i in 10:
				await process_frame
		if combat != null:
			combat.set("weapon", null)
		var rig: Node3D = _main.player.rig
		rig.call("stop_mocap")
		print("=== %s" % id)
		for st in STYLES:
			rig.call("play_gesture", st)
			rig.set("_talk_prev", {})
			var samples: Array = []
			var worst_elbow := 180.0
			for i in 75:
				rig.call("animate", DT, 0.0, true, st)
				# Start sampling only after the arm has risen into the gesture.
				# `_arm_blend` ramps from 0 at 7/s, so the first 15 frames are the
				# arm travelling from hanging to posed — real motion, but it belongs
				# to the blend and not to the gesture. Measured before this skip:
				# `explain` scored 0.56 m of spread against 0.02-0.10 m for every
				# other style, which is that ramp and nothing else.
				if i >= 15 and (i % 10 == 0 or i == 74):
					samples.append(_hands(rig))
					worst_elbow = minf(worst_elbow, _min_elbow(rig))
				await process_frame
			var travel := 0.0
			var spread := 0.0
			for s in samples:
				travel = maxf(travel, (s as Dictionary)["r"].distance_to(
					(samples[0] as Dictionary)["r"]))
			for a in samples:
				for b in samples:
					for side in ["l", "r"]:
						spread = maxf(spread, ((a as Dictionary)[side] as Vector3)
							.distance_to((b as Dictionary)[side] as Vector3))
			print("  %-10s hand travel %.3f m  spread %.3f m  min elbow %.1f deg" % [
				st, travel, spread, worst_elbow])
			# One frame from the middle of the gesture, photographed.
			var feet := rig.global_position
			var fwd: Vector3 = rig.skel.global_transform.basis.z
			fwd.y = 0.0
			fwd = fwd.normalized()
			cam.global_position = feet + fwd * 2.6 + Vector3(0, 1.05, 0)
			cam.look_at(feet + Vector3(0, 0.95, 0), Vector3.UP)
			await RenderingServer.frame_post_draw
			await RenderingServer.frame_post_draw
			var img: Image = vp.get_texture().get_image()
			if img:
				img.save_png(ProjectSettings.globalize_path(
					OUT.path_join("%s_%s.png" % [id, st])))
	quit()


func _hands(rig: Node3D) -> Dictionary:
	var sk: Skeleton3D = rig.get("skel") as Skeleton3D
	var out := {}
	for side in ["l", "r"]:
		var i := sk.find_bone(String(rig.call("_bn", "hand_" + side)))
		out[side] = sk.get_bone_global_pose(i).origin if i >= 0 else Vector3.ZERO
	return out


## Smallest elbow angle over the arm bones, in degrees. A locked arm reads 175+.
func _min_elbow(rig: Node3D) -> float:
	var sk: Skeleton3D = rig.get("skel") as Skeleton3D
	var best := 180.0
	for side in ["l", "r"]:
		var ua := sk.find_bone(String(rig.call("_bn", "upperarm_" + side)))
		var la := sk.find_bone(String(rig.call("_bn", "lowerarm_" + side)))
		var hd := sk.find_bone(String(rig.call("_bn", "hand_" + side)))
		if ua < 0 or la < 0 or hd < 0:
			continue
		var a := sk.get_bone_global_pose(ua).origin
		var b := sk.get_bone_global_pose(la).origin
		var c := sk.get_bone_global_pose(hd).origin
		var v1 := a - b
		var v2 := c - b
		if v1.length() < 1e-5 or v2.length() < 1e-5:
			continue
		best = minf(best, rad_to_deg(v1.angle_to(v2)))
	return best