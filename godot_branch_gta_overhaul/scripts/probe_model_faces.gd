extends SceneTree
## Render each of the five new commercial GLBs from all four sides, one model per
## frame and one frame per side, so the storefront side is identified from pixels
## rather than from an assumption about Blender axes.
## Windowed run (no --headless): needs a real renderer.
##
## Output: res://shots/model_faces/<model>_<side>.png

const OUT := "res://shots/model_faces"
const MODELS := [
	"shop_main_street",
	"shop_corner_diner",
	"shop_grocery",
	"shop_arcade",
	"public_police_station",
]


func _initialize() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	# The root window is not in the tree on the first instruction of _initialize,
	# so a camera added now has no global transform and look_at() fails.
	await process_frame

	var env := WorldEnvironment.new()
	var e := Environment.new()
	e.background_mode = Environment.BG_COLOR
	e.background_color = Color(0.42, 0.52, 0.62)
	e.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	e.ambient_light_color = Color(0.78, 0.80, 0.84)
	e.ambient_light_energy = 1.7
	env.environment = e
	get_root().add_child(env)

	var sun := DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-48, -40, 0)
	sun.light_energy = 2.0
	sun.shadow_enabled = false
	get_root().add_child(sun)

	var ground := MeshInstance3D.new()
	var pm := PlaneMesh.new()
	pm.size = Vector2(300, 300)
	ground.mesh = pm
	var gm := StandardMaterial3D.new()
	gm.albedo_color = Color(0.34, 0.40, 0.30)
	ground.material_override = gm
	get_root().add_child(ground)

	var cam := Camera3D.new()
	cam.far = 800.0
	cam.fov = 40.0
	get_root().add_child(cam)
	cam.current = true

	for name_s in MODELS:
		var p := "res://assets/buildings/%s.glb" % name_s
		if not ResourceLoader.exists(p):
			print("missing ", p)
			continue
		var scene: PackedScene = load(p) as PackedScene
		var inst: Node3D = scene.instantiate() as Node3D
		get_root().add_child(inst)
		await process_frame
		var box: AABB = _scene_aabb(inst)
		var c: Vector3 = box.get_center()
		var r: float = maxf(box.size.x, box.size.z)
		var dist: float = r * 2.05 + 6.0
		var eye_y: float = c.y + box.size.y * 0.6
		var views := [
			["negZ", Vector3(c.x, eye_y, c.z - dist)],
			["posZ", Vector3(c.x, eye_y, c.z + dist)],
			["negX", Vector3(c.x - dist, eye_y, c.z)],
			["posX", Vector3(c.x + dist, eye_y, c.z)],
		]
		for v in views:
			cam.global_position = v[1]
			cam.look_at(Vector3(c.x, c.y, c.z), Vector3.UP)
			for i in 8:
				await process_frame
			var img := get_root().get_texture().get_image()
			img.save_png(ProjectSettings.globalize_path(OUT.path_join("%s_%s.png" % [name_s, v[0]])))
			print("shot %s_%s size=(%.1f,%.1f,%.1f)" % [name_s, v[0], box.size.x, box.size.y, box.size.z])
		inst.queue_free()
		await process_frame
	quit()


func _scene_aabb(root: Node) -> AABB:
	var box := AABB()
	var first := true
	for n in root.find_children("*", "MeshInstance3D", true, false):
		var mi: MeshInstance3D = n as MeshInstance3D
		if mi.mesh == null:
			continue
		var b: AABB = mi.global_transform * mi.mesh.get_aabb()
		if first:
			box = b
			first = false
		else:
			box = box.merge(b)
	return box