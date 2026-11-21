extends SceneTree
## Renders one sheet of single-axis bone rotations so the local-axis meaning of
## each bone is settled from pixels. Prints the hand/jaw world position for each
## cell too, which is enough to name the direction numerically afterwards.

const MODEL := "res://assets/people/eric.glb"
const OUT := "res://shots/axes"
const CELLS := [
	["upperarm_l", Vector3(1, 0, 0), 60.0], ["upperarm_l", Vector3(1, 0, 0), -60.0],
	["upperarm_l", Vector3(0, 0, 1), 60.0], ["upperarm_l", Vector3(0, 0, 1), -60.0],
	["upperarm_l", Vector3(0, 1, 0), 60.0], ["upperarm_l", Vector3(0, 1, 0), -60.0],
	["lowerarm_l", Vector3(1, 0, 0), -90.0], ["lowerarm_l", Vector3(0, 0, 1), -90.0],
	["jaw", Vector3(1, 0, 0), 22.0], ["jaw", Vector3(0, 0, 1), 22.0],
	["upperleg_l", Vector3(1, 0, 0), -45.0], ["upperleg_l", Vector3(1, 0, 0), 45.0],
]

var _vp: SubViewport
var _cam: Camera3D


func _initialize() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	_vp = SubViewport.new()
	_vp.size = Vector2i(560, 760)
	_vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	_vp.own_world_3d = true
	get_root().add_child(_vp)
	_cam = Camera3D.new()
	_cam.fov = 32
	_vp.add_child(_cam)
	var env := WorldEnvironment.new()
	var e := Environment.new()
	e.background_mode = Environment.BG_COLOR
	e.background_color = Color(0.26, 0.30, 0.34)
	e.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	e.ambient_light_color = Color(0.85, 0.87, 0.9)
	e.ambient_light_energy = 1.6
	env.environment = e
	_vp.add_child(env)
	var key := DirectionalLight3D.new()
	key.rotation_degrees = Vector3(-35, 40, 0)
	key.light_energy = 1.6
	_vp.add_child(key)

	for c in CELLS:
		var inst: Node3D = load(MODEL).instantiate()
		_vp.add_child(inst)
		await process_frame
		var sk := _find(inst)
		var bi := sk.find_bone(String(c[0]))
		sk.set_bone_pose_rotation(bi, Quaternion(c[1], deg_to_rad(float(c[2]))))
		sk.force_update_all_bone_transforms()
		await process_frame
		_cam.look_at_from_position(Vector3(2.3, 1.5, 2.5), Vector3(0, 1.25, 0), Vector3.UP)
		for i in 4:
			await process_frame
		RenderingServer.force_draw(true)
		await process_frame
		var img := _vp.get_texture().get_image()
		var tag := "%s_%s_%+d" % [c[0], _axis_name(c[1]), int(c[2])]
		if img:
			img.save_png(ProjectSettings.globalize_path(OUT.path_join(tag + ".png")))
		var probe: String = {"upperarm_l": "hand_l", "lowerarm_l": "hand_l",
			"jaw": "jaw_end", "upperleg_l": "foot_l"}.get(String(c[0]), String(c[0]))
		var pi := sk.find_bone(probe)
		print("%-26s %s -> %s" % [tag, probe, sk.get_bone_global_pose(pi).origin])
		inst.queue_free()
		await process_frame
	quit()


func _axis_name(v: Vector3) -> String:
	if absf(v.x) > 0.5:
		return "X"
	if absf(v.y) > 0.5:
		return "Y"
	return "Z"


func _find(n: Node) -> Skeleton3D:
	if n is Skeleton3D:
		return n
	for c in n.get_children():
		var r := _find(c)
		if r:
			return r
	return null