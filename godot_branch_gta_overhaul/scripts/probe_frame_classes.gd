extends SceneTree
## A character map of what the ground art is showing at the spawn frame.
##
## Selecting the exact pose of hawkins_06_spawn and casting one ray per cell,
## this prints which colour family the ground shader samples there. The point is
## to see the SHAPE of the artefacts - a band of hedge glyphs, a diagonal white
## patch - as a picture, instead of scrolling a list of RGB triples.
##
## Legend:
##   .  asphalt (86,88,97)          #  sidewalk (134,134,137)
##   w  bright pavement (186,186,194) or near-white
##   H  hedge green (54,143,104)    k  near-black outline (35,35,35)
##   g  dark green foliage/grass    b  blue/steel (71,115,126)
##   r  red/brown                   ?  anything else
##
## Run windowed (Vulkan); needs the real camera pose, which --headless lacks.

const OUT := "res://shots/ground/frame_classes.txt"


func _initialize() -> void:
	var vp := SubViewport.new()
	vp.size = Vector2i(1600, 900)
	vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	vp.own_world_3d = true
	get_root().add_child(vp)
	var main: Node3D = load("res://scenes/main.tscn").instantiate()
	vp.add_child(main)
	for i in 40:
		await process_frame

	var p: Player = main.get("player") as Player
	p.global_position = Vector3(-223.0, 0.2, 101.0)
	if p.rig:
		p.rig.global_position = p.global_position
		p.rig.rotation.y = PI
	p.yaw = 0.0
	p.pitch = -0.02
	p.snap_camera()
	for i in 12:
		await process_frame

	var cam: Camera3D = main.get("camera") as Camera3D
	var art: Image = load("res://assets/world/hawkins_world.png").get_image()
	var aw := art.get_width()
	var ah := art.get_height()
	var f := FileAccess.open(OUT, FileAccess.WRITE)
	f.store_line("camera %s" % cam.global_position)
	f.store_line("basis %s" % cam.global_basis)

	var cols := 118
	var rows := 44
	var counts := {}
	for j in rows:
		var line := ""
		var sy := (float(j) + 0.5) / rows * 900.0
		for i in cols:
			var sx := (float(i) + 0.5) / cols * 1600.0
			var o: Vector3 = cam.project_ray_origin(Vector2(sx, sy))
			var d: Vector3 = cam.project_ray_normal(Vector2(sx, sy))
			if d.y > -0.02:
				line += " "   # sky
				continue
			var t := -o.y / d.y
			var hit := o + d * t
			var tx := hit.x + 336.0
			var ty := hit.z + 192.0
			if tx < 0.0 or ty < 0.0 or tx > 672.0 or ty > 384.0:
				line += " "
				continue
			var px := clampi(int(tx * 8.0), 0, aw - 1)
			var py := clampi(int(ty * 8.0), 0, ah - 1)
			var c := art.get_pixel(px, py)
			var r := int(c.r * 255.0)
			var g := int(c.g * 255.0)
			var b := int(c.b * 255.0)
			var ch := "?"
			if absi(r - 86) <= 4 and absi(g - 88) <= 4 and absi(b - 97) <= 5:
				ch = "."
			elif absi(r - 134) <= 4 and absi(g - 134) <= 4 and absi(b - 137) <= 4:
				ch = "#"
			elif absi(r - 54) <= 6 and absi(g - 143) <= 8 and absi(b - 104) <= 8:
				ch = "H"
			elif r < 50 and g < 50 and b < 50:
				ch = "k"
			elif r > 170 and g > 170 and b > 170:
				ch = "w"
			elif g > r + 12 and g > b + 8:
				ch = "g"
			elif b > r + 20 and b > g:
				ch = "b"
			elif r > g + 20:
				ch = "r"
			counts[ch] = int(counts.get(ch, 0)) + 1
			line += ch
		f.store_line(line)
	f.store_line(str(counts))
	f.store_line("DONE")
	f.close()
	print("wrote ", ProjectSettings.globalize_path(OUT))
	quit(0)