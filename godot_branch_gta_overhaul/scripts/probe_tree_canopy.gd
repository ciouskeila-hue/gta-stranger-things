extends SceneTree
## Does replacing leaf-card normals with spherical canopy normals fix the trees?
##
## tree-fix measured that every leaf card in all twelve species is a vertical
## one-sided plate (0.0% up/down normals), and fixed the lighting so the plates
## are no longer black. The remaining defect it could not fix in its scope is
## geometric: a crown is a stack of hard-edged plates lit one plate at a time.
##
## world_builder._canopy_normals now points every leaf normal outward from the
## crown centre. This measures that change on the real build path, at the two
## distances that matter: 5 m (the plate edges were the complaint) and 20 m.
##
## Run windowed (Vulkan).

const OUT := "res://shots/trees2"


func _stats(img: Image, r: Rect2i) -> String:
	var n := 0
	var s := 0.0
	var dark := 0
	var lo := 1.0
	var hi := 0.0
	for y in range(r.position.y, r.position.y + r.size.y, 2):
		for x in range(r.position.x, r.position.x + r.size.x, 2):
			var px := img.get_pixel(x, y)
			var l := 0.2126 * px.r + 0.7152 * px.g + 0.0722 * px.b
			# Foliage test: green-dominant and not sky.
			if px.b > px.g * 1.02:
				continue
			if px.g < px.r * 0.95:
				continue
			n += 1
			s += l
			lo = minf(lo, l)
			hi = maxf(hi, l)
			if l < 0.12:
				dark += 1
	if n == 0:
		return "no foliage px"
	return "n=%5d meanLum=%.3f dark=%4.1f%% range=%.2f..%.2f" % [
		n, s / float(n), 100.0 * dark / float(n), lo, hi]


func _initialize() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	var main: Node3D = load("res://scenes/main.tscn").instantiate()
	root.add_child(main)
	for i in 60:
		await process_frame
	var hud := main.get("hud") as CanvasLayer
	if hud:
		hud.visible = false
	var p: Player = main.get("player") as Player

	# The suspicious tree in shot 01 stands at about (-87, 0, -143); stand 5 m
	# from it looking at it, then 20 m.
	for d in [[5.0, "05m"], [20.0, "20m"]]:
		var dist := float(d[0])
		p.global_position = Vector3(-87.0 - dist, 0.2, -143.0)
		if p.rig:
			p.rig.global_position = p.global_position
			p.rig.visible = false
		p.yaw = -PI * 0.5
		p.pitch = 0.10
		p.snap_camera()
		for i in 12:
			await process_frame
		await RenderingServer.frame_post_draw
		var img: Image = root.get_texture().get_image()
		img.save_png(ProjectSettings.globalize_path(
				OUT.path_join("tree_%s.png" % String(d[1]))))
		print("tree %-4s %s" % [String(d[1]),
				_stats(img, Rect2i(760, 200, 500, 500))])
	quit(0)