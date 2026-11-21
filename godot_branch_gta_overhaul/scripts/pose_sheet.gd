extends SceneTree
## Renders the semantic pose vocabulary in rig.gd — walk at four phases, idle,
## and the three speech gestures — so the mapping can be checked by eye.
##
## This is the check that "arm_raise lifts the arm" and "arm_swing moves it
## forward", not just that something rotates.

const OUT := "res://shots/pose2"
const RIG := "hopper"
const RigScript := preload("res://scripts/rig.gd")

var _vp: SubViewport


func _initialize() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	_vp = SubViewport.new()
	_vp.size = Vector2i(520, 700)
	_vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	_vp.own_world_3d = true
	get_root().add_child(_vp)
	var cam := Camera3D.new()
	cam.fov = 30
	_vp.add_child(cam)
	var env := WorldEnvironment.new()
	var e := Environment.new()
	e.background_mode = Environment.BG_COLOR
	e.background_color = Color(0.26, 0.30, 0.34)
	e.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	e.ambient_light_color = Color(0.84, 0.86, 0.9)
	e.ambient_light_energy = 1.6
	env.environment = e
	_vp.add_child(env)
	var key := DirectionalLight3D.new()
	key.rotation_degrees = Vector3(-38, 35, 0)
	key.light_energy = 1.7
	_vp.add_child(key)
	# a floor, so foot contact is visible
	var floor_mi := MeshInstance3D.new()
	var pm := PlaneMesh.new()
	pm.size = Vector2(12, 12)
	floor_mi.mesh = pm
	_vp.add_child(floor_mi)

	# side-on view: walking is a sagittal motion and reads from the side
	cam.look_at_from_position(Vector3(3.4, 1.35, 0.2), Vector3(0, 1.05, 0), Vector3.UP)

	var rig: Node3D = RigScript.new()
	if not rig.build(RIG):
		print("rig build failed")
		quit()
		return
	_vp.add_child(rig)

	var cases := [
		["idle", 0.0, false, ""],
		["walk0", 5.2, false, ""],
		["walk_q", 5.2, false, ""],
		["walk_h", 5.2, false, ""],
		["walk_3q", 5.2, false, ""],
		["talk_explain", 0.0, true, "explain"],
		["talk_command", 0.0, true, "command"],
		["talk_small", 0.0, true, "small"],
	]
	for c in cases:
		# drive the rig at a fixed 60 Hz for the duration of one case
		var dt := 1.0 / 60.0
		var steps := 18
		if String(c[0]).begins_with("walk_h"):
			steps = 40
		for i in steps:
			rig.animate(dt, float(c[1]), bool(c[2]), String(c[3]))
		for i in 3:
			await process_frame
		RenderingServer.force_draw(true)
		await process_frame
		var img := _vp.get_texture().get_image()
		if img:
			img.save_png(ProjectSettings.globalize_path(OUT.path_join("%s.png" % c[0])))
			print("saved %s" % c[0])
	quit()