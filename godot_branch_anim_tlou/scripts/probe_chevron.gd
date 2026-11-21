extends SceneTree
## Which art texels are the green/black chevrons lying on the road at spawn?
##
## The frame hawkins_06_spawn.png (scene (-223, 101)) shows hard-edged
## green/black/white zig-zags on the tarmac. Everything downstream of that
## frame depends on knowing whether the pattern is (a) painted into the 2D map
## art and simply magnified by a near-ground camera, or (b) an artefact of the
## ground shader's detail/normal bands. Guessing between those two has already
## cost one wrong edit, so this casts rays through the exact shot pose and
## prints, for every hit, the world position, the town metres, and the art
## pixel colour that the ground shader samples there.
##
## Usage:
##   godot --script res://scripts/probe_chevron.gd

const OUT := "user://probe_chevron.txt"

var _main: Node3D


func _initialize() -> void:
	var vp := SubViewport.new()
	vp.size = Vector2i(1920, 1080)
	vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	vp.own_world_3d = true
	get_root().add_child(vp)
	var ps: PackedScene = load("res://scenes/main.tscn")
	_main = ps.instantiate()
	vp.add_child(_main)
	for i in 30:
		await process_frame

	var p: Player = _main.player
	p.global_position = Vector3(-223.0, 0.2, 101.0)
	if p.rig:
		p.rig.global_position = p.global_position
		p.rig.rotation.y = 0.0 + PI
	p.yaw = 0.0
	p.pitch = -0.02
	p.snap_camera()
	for i in 10:
		await process_frame

	var cam: Camera3D = _main.camera
	var art: Image = load("res://assets/world/hawkins_world.png").get_image()
	var cw := 1920.0
	var ch := 1080.0
	var f := FileAccess.open(OUT, FileAccess.WRITE)

	f.store_line("camera %s  basis %s  fov %.1f" % [cam.global_position, cam.global_basis, cam.fov])

	# The chevron band crossed the frame around y = 560..760 px in a 1080-tall
	# shot, i.e. roughly a third to two thirds down, on the left half. Sample a
	# grid over exactly that band.
	for row in range(0, 9):
		var sy := 560.0 + row * 25.0
		var line := ""
		for col in range(0, 13):
			var sx := 40.0 + col * 90.0
			var from: Vector3 = cam.project_ray_origin(Vector2(sx, sy))
			var dir: Vector3 = cam.project_ray_normal(Vector2(sx, sy))
			if absf(dir.y) < 0.0001:
				line += "   ---  "
				continue
			var t := -from.y / dir.y
			if t <= 0.0:
				line += "   ---  "
				continue
			var hit := from + dir * t
			var tx := hit.x + 336.0
			var ty := hit.z + 192.0
			if tx < 0.0 or ty < 0.0 or tx > 672.0 or ty > 384.0:
				line += " OOB   "
				continue
			var px := int(tx * 8.0)
			var py := int(ty * 8.0)
			px = clampi(px, 0, art.get_width() - 1)
			py = clampi(py, 0, art.get_height() - 1)
			var c := art.get_pixel(px, py)
			line += " %3d,%3d,%3d" % [int(c.r * 255.0), int(c.g * 255.0), int(c.b * 255.0)]
			if row == 4 and col == 6:
				f.store_line("sample px(%.0f,%.0f) world %s town (%.1f,%.1f) art px (%d,%d)"
						% [sx, sy, hit, tx, ty, px, py])
		f.store_line("y=%.0f |%s" % [sy, line])

	# Also: the art directly under the hero and 2, 4, 6 m ahead of the camera,
	# so the near-field pattern can be read as metres rather than as pixels.
	var ahead := Vector3(0.0, 0.0, -1.0)
	for d in [0.0, 1.0, 2.0, 3.0, 4.0, 6.0, 8.0, 12.0]:
		var w: Vector3 = p.global_position + ahead * d
		var tx := w.x + 336.0
		var ty := w.z + 192.0
		var px := clampi(int(tx * 8.0), 0, art.get_width() - 1)
		var py := clampi(int(ty * 8.0), 0, art.get_height() - 1)
		var c := art.get_pixel(px, py)
		f.store_line("%4.1f m ahead  town (%6.1f,%6.1f)  art px (%d,%d)  rgb %d,%d,%d"
				% [d, tx, ty, px, py, int(c.r * 255.0), int(c.g * 255.0), int(c.b * 255.0)])

	f.store_line("DONE")
	f.close()
	print("wrote ", ProjectSettings.globalize_path(OUT))
	quit(0)