extends SceneTree

func _initialize() -> void:
	var mirror = MeshInstance3D.new()
	mirror.mesh = QuadMesh.new()
	var script = load("res://addons/smart_planar_reflector/Internal/PlanarReflector.gd") as GDScript
	mirror.set_script(script)
	var cam = Camera3D.new()
	root.add_child(cam)
	root.add_child(mirror)
	mirror.set("camera_override", cam)
	var mat = load("res://addons/smart_planar_reflector/mat_planar_reflection.tres") as ShaderMaterial
	mirror.set_surface_override_material(0, mat)
	mirror.call("init_mirror")
	print("mirror.material_override:", mirror.material_override != null)
	print("mirror surface 0 mat:", mirror.get_surface_override_material(0) != null)
	var s0 = mirror.get_surface_override_material(0) as ShaderMaterial
	if s0:
		print("shader_parameter/reflection_texture:", s0.get_shader_parameter("reflection_texture") != null)
	quit(0)