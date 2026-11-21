extends SceneTree
## Street-level audit shots: put a camera at eye height on the road in front of
## the largest buildings and look at them. Windowed only (Vulkan needed).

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
	cam.fov = 62.0
	get_root().add_child(cam)
	cam.current = true

	var f := FileAccess.open("res://data/world3d.json", FileAccess.READ)
	var town: Dictionary = JSON.parse_string(f.get_as_text())
	f.close()
	var entries: Array = town.get("buildings", [])
	var wb_w := float(town.get("worldW", 672))
	var wb_d := float(town.get("worldD", 384))

	# Biggest parcels first: those are the downtown blocks the player sees.
	var idx: Array = []
	for i in entries.size():
		var e: Dictionary = entries[i]
		idx.append({"i": i, "a": float(e["w"]) * float(e["d"])})
	idx.sort_custom(func(a, b): return float(a["a"]) > float(b["a"]))

	var shot := 0
	for k in idx:
		if shot >= 8:
			break
		var e: Dictionary = entries[int(k["i"])]
		var cx: float = float(e["x"]) + float(e["w"]) * 0.5 - wb_w * 0.5
		var cz: float = float(e["y"]) + float(e["d"]) * 0.5 - wb_d * 0.5
		var half: float = float(e["d"]) * 0.5
		var eye := Vector3(cx, 1.7, cz + half + 9.0)
		var look := Vector3(cx, 4.0, cz)
		cam.global_position = eye
		cam.look_at(look, Vector3.UP)
		for i in 10:
			await process_frame
		var img := get_root().get_texture().get_image()
		var tag := "bldg_%02d_%s" % [shot, String(e.get("style", "?"))]
		img.save_png(ProjectSettings.globalize_path(OUT.path_join(tag + ".png")))
		print("shot %s  parcel %.0fx%.0f at (%.0f,%.0f)" % [tag,
			float(e["w"]), float(e["d"]), cx, cz])
		shot += 1
	quit()