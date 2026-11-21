extends SceneTree
## Pick the town's exposure by measurement, not by taste.
##
## In the current street frame the ROAD measures brighter than the SKY (road
## p50 0.62 against sky 0.55). That single fact is what makes the frame read as
## washed out: in daylight no ground surface is brighter than the sky it sits
## under, and the eye reads a pale, evenly lit floor as snow or as white sand.
##
## This renders the same pose at a small grid of exposure / sun / ambient values
## and prints, for each, the median luminance of a road patch, a pavement patch
## and a sky patch. The value that is shipped is then the one where
##   road  ~ 0.30-0.38,  pavement ~ 0.45-0.55,  sky ~ 0.55-0.70,  sky > road,
## which is the ordering a real photograph of this street has.
##
## Run windowed (Vulkan); --headless draws nothing.

const OUT := "res://shots/tone"

# Patches, in the 1600x900 frame, chosen once from a_shader.png and known to be
# purely one surface each: road in front of the camera, pavement to the right,
# sky in the upper left away from clouds at the frame edge.
const ROAD := Rect2i(300, 640, 600, 200)
const PAVE := Rect2i(1240, 640, 300, 180)
const SKY := Rect2i(60, 40, 420, 140)


func _med(img: Image, r: Rect2i) -> float:
	var acc: Array[float] = []
	for y in range(r.position.y, r.position.y + r.size.y, 4):
		for x in range(r.position.x, r.position.x + r.size.x, 4):
			var c := img.get_pixel(x, y)
			acc.append(c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722)
	acc.sort()
	return acc[acc.size() / 2]


func _initialize() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	var vp := SubViewport.new()
	vp.size = Vector2i(1600, 900)
	vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	vp.own_world_3d = true
	get_root().add_child(vp)
	var main: Node3D = load("res://scenes/main.tscn").instantiate()
	vp.add_child(main)
	for i in 50:
		await process_frame

	var hud := main.get("hud") as CanvasLayer
	if hud:
		hud.visible = false
	var p: Player = main.get("player") as Player
	p.global_position = Vector3(-223.0, 0.2, 101.0)
	if p.rig:
		p.rig.global_position = p.global_position
		p.rig.rotation.y = PI
		p.rig.visible = false
	p.yaw = 0.0
	p.pitch = -0.02
	p.snap_camera()
	for i in 10:
		await process_frame

	var we: WorldEnvironment = main.get("env_node") as WorldEnvironment
	var env := we.environment
	var sun: DirectionalLight3D = main.get("sun") as DirectionalLight3D
	var sky_mat := env.sky.sky_material as ProceduralSkyMaterial

	print("%-6s %-6s %-6s | %-6s %-6s %-6s  sky>road" % ["expo", "sun", "amb", "road", "pave", "sky"])
	# Exposure is the global gain; sun and ambient split the same total light, so
	# the frame's contrast changes with their ratio while its brightness changes
	# with exposure. Sweeping both covers the space cheaply.
	for expo in [0.62, 0.70, 0.82]:
		for pair in [[1.32, 0.62], [1.15, 0.52], [1.05, 0.42]]:
			env.tonemap_exposure = expo
			sun.light_energy = float(pair[0])
			env.ambient_light_energy = float(pair[1])
			# Sky has to move with the sun or it becomes a dark ceiling over a lit
			# town: the same energy that lights the ground lights the sky dome.
			sky_mat.sky_energy_multiplier = 0.55 * (float(pair[0]) / 1.32 + 0.15)
			for i in 8:
				await process_frame
			await RenderingServer.frame_post_draw
			var img: Image = vp.get_texture().get_image()
			var road := _med(img, ROAD)
			var pave := _med(img, PAVE)
			var sky := _med(img, SKY)
			print("%-6.2f %-6.2f %-6.2f | %-6.3f %-6.3f %-6.3f  %s"
					% [expo, pair[0], pair[1], road, pave, sky,
					   "yes" if sky > road else "NO"])
			img.save_png(ProjectSettings.globalize_path(
					OUT.path_join("t_%d_%d.png" % [int(expo * 100), int(float(pair[0]) * 100)])))
	quit(0)