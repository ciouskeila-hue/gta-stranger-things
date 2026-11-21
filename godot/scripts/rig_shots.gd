extends SceneTree
## Renders the rig from front and side in four states. Writes to shots/rig/.
## Also prints the hand/foot positions next to each shot, so the picture and the
## numbers can be compared in one place.

const RigScript := preload("res://scripts/rig.gd")
const OUT := "res://shots/rig"

var _vp: SubViewport
var _cam: Camera3D
var _log: FileAccess


func _initialize() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	_log = FileAccess.open(ProjectSettings.globalize_path("res://rigshots.log"), FileAccess.WRITE)
	_vp = SubViewport.new()
	_vp.size = Vector2i(460, 700)
	_vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	_vp.own_world_3d = true
	get_root().add_child(_vp)
	_cam = Camera3D.new()
	_cam.fov = 34
	_vp.add_child(_cam)
	var env := WorldEnvironment.new()
	var e := Environment.new()
	e.background_mode = Environment.BG_COLOR
	e.background_color = Color(0.55, 0.60, 0.65)
	e.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	e.ambient_light_color = Color(0.9, 0.92, 0.95)
	e.ambient_light_energy = 1.3
	env.environment = e
	_vp.add_child(env)
	var key := DirectionalLight3D.new()
	key.rotation_degrees = Vector3(-40, 30, 0)
	key.light_energy = 1.6
	key.shadow_enabled = true
	_vp.add_child(key)
	var floor_mi := MeshInstance3D.new()
	var pm := PlaneMesh.new()
	pm.size = Vector2(20, 20)
	floor_mi.mesh = pm
	var fm := StandardMaterial3D.new()
	fm.albedo_color = Color(0.34, 0.37, 0.33)
	floor_mi.material_override = fm
	_vp.add_child(floor_mi)

	var rig: Node3D = RigScript.new()
	_vp.add_child(rig)
	if not rig.build("hopper"):
		_mark("build failed")
		quit()
		return

	var states := [
		["idle", 0.0, false, ""],
		["walk", 5.2, false, ""],
		["talk_explain", 0.0, true, "explain"],
		["talk_command", 0.0, true, "command"],
	]
	# Settle the walk phase to a stride position rather than a passing pose.
	for s in states:
		var steps := 26
		for i in steps:
			rig.animate(1.0 / 60.0, float(s[1]), bool(s[2]), String(s[3]))
		await process_frame
		rig.skel.force_update_all_bone_transforms()
		var hand: Vector3 = rig.skel.get_bone_global_pose(rig.skel.find_bone("hand_l")).origin
		var foot: Vector3 = rig.skel.get_bone_global_pose(rig.skel.find_bone("foot_l")).origin
		var head: Vector3 = rig.skel.get_bone_global_pose(rig.skel.find_bone("head")).origin
		_mark("%-14s hand=%s foot=%s head=%s" % [s[0], hand, foot, head])

		for view in ["front", "side"]:
			var pos := Vector3(0, 1.15, 3.6) if view == "front" else Vector3(3.6, 1.15, 0.0)
			_cam.look_at_from_position(pos, Vector3(0, 1.05, 0), Vector3.UP)
			for i in 3:
				await process_frame
			await RenderingServer.frame_post_draw
			var img := _vp.get_texture().get_image()
			if img:
				img.save_png(ProjectSettings.globalize_path(OUT.path_join("%s_%s.png" % [s[0], view])))
				_mark("  saved %s_%s" % [s[0], view])
	_mark("done")
	quit()


func _mark(s: String) -> void:
	_log.store_line(s)
	_log.flush()