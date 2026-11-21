extends SceneTree

func _initialize() -> void:
	var mirror = MeshInstance3D.new()
	mirror.mesh = QuadMesh.new() # MUST HAVE MESH FIRST!
	var script = load("res://addons/smart_planar_reflector/Internal/PlanarReflector.gd") as GDScript
	mirror.set_script(script)
	var cam = Camera3D.new()
	mirror.set("camera_override", cam)
	var mat = load("res://addons/smart_planar_reflector/mat_planar_reflection.tres") as ShaderMaterial
	mirror.set_surface_override_material(0, mat)
	root.add_child(cam)
	root.add_child(mirror)
	mirror.call("init_mirror")
	print("Reflector camera: ", mirror.get("reflect_camera"))
	print("Reflector viewport: ", mirror.get("reflect_viewport"))
	if mirror.get("reflect_camera"):
		var rcam = mirror.get("reflect_camera") as Camera3D
		print("  rcam current: ", rcam.current)
		print("  rcam cull_mask: ", rcam.cull_mask)
	quit(0)