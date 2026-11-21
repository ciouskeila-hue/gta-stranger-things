extends SceneTree
## Targeted shots at world XZ positions passed after "--".

const OUT := "res://shots/audit"


func _initialize() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	var main: Node3D = load("res://scenes/main.tscn").instantiate()
	get_root().add_child(main)
	for i in 60:
		await process_frame
	var pcam: Camera3D = main.get("camera") as Camera3D
	if pcam:
		pcam.current = false
	var cam := Camera3D.new()
	cam.far = 4000.0
	cam.fov = 60.0
	get_root().add_child(cam)
	cam.current = true

	var args := OS.get_cmdline_user_args()
	for a in args:
		# "name,x,z,dist,height"
		var parts: PackedStringArray = String(a).split(",")
		var nm: String = parts[0]
		var cx: float = float(parts[1])
		var cz: float = float(parts[2])
		var dist: float = float(parts[3])
		var eyeh: float = float(parts[4])
		var lookh: float = float(parts[5])
		cam.global_position = Vector3(cx, eyeh, cz + dist)
		cam.look_at(Vector3(cx, lookh, cz), Vector3.UP)
		for i in 10:
			await process_frame
		var img := get_root().get_texture().get_image()
		img.save_png(ProjectSettings.globalize_path(OUT.path_join(nm + ".png")))
		print("shot ", nm)
	quit()