extends SceneTree
## Photograph the parked cars in the real game scene, and a hero standing next
## to one, so the new sedan model can be judged in context rather than in a
## Blender studio render.
##
## Run windowed (Vulkan): --headless draws nothing.

const OUT := "res://shots/vehicle"


func _initialize() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	var main: Node3D = load("res://scenes/main.tscn").instantiate()
	get_root().add_child(main)
	for i in 90:
		await process_frame

	var we: WorldEnvironment = main.get("env_node") as WorldEnvironment
	if we and we.environment:
		we.environment.fog_enabled = false

	var pcam: Camera3D = main.get("camera") as Camera3D
	if pcam:
		pcam.current = false

	var cars: Array = _find_cars(main)

	print("cars found: ", cars.size())
	if cars.is_empty():
		quit(1)
		return

	var car: Vehicle = cars[0]
	var around: Vector3 = car.global_position

	# Put the hero beside the first car so scale is legible.
	var player: Player = main.get("player") as Player
	if player:
		player.global_position = around + Vector3(1.6, 0.2, 1.2)

	var cam := Camera3D.new()
	cam.far = 4000.0
	cam.fov = 48.0
	get_root().add_child(cam)
	cam.current = true

	var views := [
		[around + Vector3(4.6, 2.1, 4.6), around + Vector3(0, 0.85, 0), "car_3q"],
		[around + Vector3(-5.2, 1.5, 0.4), around + Vector3(0, 0.8, 0), "car_side"],
		[around + Vector3(1.4, 1.55, -5.4), around + Vector3(0, 0.8, 0), "car_rear"],
	]
	for v in views:
		cam.global_position = v[0]
		cam.look_at(v[1], Vector3.UP)
		for i in 10:
			await process_frame
		var img: Image = get_root().get_texture().get_image()
		img.save_png(ProjectSettings.globalize_path(OUT.path_join(String(v[2]) + ".png")))
		print("shot ", v[2], " ", img.get_width(), "x", img.get_height())

	quit(0)


func _find_cars(n: Node) -> Array:
	var out: Array = []
	if n is Vehicle:
		out.append(n)
	for c in n.get_children():
		out.append_array(_find_cars(c))
	return out