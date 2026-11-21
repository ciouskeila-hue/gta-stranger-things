extends SceneTree
## Renders one model from +Z and -Z with a camera placed explicitly, so the
## facing convention can be settled by eye.
##
## The earlier render called look_at() on a camera whose parent was a
## SubViewport; Godot refused ("Node not inside tree") and the camera kept a
## default orientation, which made every shot misleading. look_at_from_position
## avoids the query entirely.

const MODEL := "res://assets/people/eric.glb"
const OUT := "res://shots"

var _vp: SubViewport


func _initialize() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	_vp = SubViewport.new()
	_vp.size = Vector2i(520, 760)
	_vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	_vp.own_world_3d = true
	get_root().add_child(_vp)

	var cam := Camera3D.new()
	cam.fov = 35
	_vp.add_child(cam)

	var env := WorldEnvironment.new()
	var e := Environment.new()
	e.background_mode = Environment.BG_COLOR
	e.background_color = Color(0.30, 0.34, 0.38)
	e.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	e.ambient_light_color = Color(0.8, 0.82, 0.86)
	e.ambient_light_energy = 1.4
	env.environment = e
	_vp.add_child(env)

	var key := DirectionalLight3D.new()
	key.rotation_degrees = Vector3(-40, 35, 0)
	key.light_energy = 1.5
	_vp.add_child(key)

	var inst: Node3D = load(MODEL).instantiate()
	_vp.add_child(inst)
	await _settle()

	# camera on +Z looking back at the model
	cam.look_at_from_position(Vector3(0, 1.3, 3.2), Vector3(0, 1.0, 0), Vector3.UP)
	await _settle()
	_save("facing_posZ.png")

	cam.look_at_from_position(Vector3(0, 1.3, -3.2), Vector3(0, 1.0, 0), Vector3.UP)
	await _settle()
	_save("facing_negZ.png")

	quit()


func _settle() -> void:
	for i in 5:
		await process_frame
	RenderingServer.force_draw(true)
	await process_frame
	await process_frame


func _save(f: String) -> void:
	var img := _vp.get_texture().get_image()
	if img:
		img.save_png(ProjectSettings.globalize_path(OUT.path_join(f)))
		print("saved ", f)
	else:
		print("no image for ", f)