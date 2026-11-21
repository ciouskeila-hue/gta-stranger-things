extends SceneTree
## Who is drawing the soft dark blobs on the road and the lawn?
##
## Every street frame has 2-5 m irregular dark patches lying on the tarmac and
## the grass. They are not in the zone map (it is flat by construction), so the
## candidates are: the micro height field riding on the albedo
## (`micro_albedo` = 0.50 means +-50 % of the albedo), the three detail bands,
## or SSAO/SSIL finding nothing on a flat plane.
##
## Renders one fixed pose with each term isolated. The blobs' owner has to be a
## picture, not an argument - the previous two attempts at this blamed the atlas
## and were wrong.
##
## Run windowed (Vulkan).

const OUT := "res://shots/blobs"
const POSE := Vector3(-91.0, 0.2, -107.0)
const YAW := 1.57


func _mean(img: Image) -> float:
	var acc := 0.0
	var n := 0
	for y in range(0, img.get_height(), 4):
		for x in range(0, img.get_width(), 4):
			var c := img.get_pixel(x, y)
			acc += c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722
			n += 1
	return acc / float(max(n, 1))


## Standard deviation of the low-frequency luminance: the blobs are exactly
## that, so this number goes DOWN when the blobs go away - a mean alone does not
## see them.
func _blobiness(img: Image) -> float:
	var w := img.get_width()
	var h := img.get_height()
	var vals := PackedFloat32Array()
	for y in range(0, h, 16):
		var row_acc := 0.0
		var row_n := 0
		for x in range(0, w, 16):
			var c := img.get_pixel(x, y)
			row_acc += c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722
			row_n += 1
		if row_n > 0:
			vals.append(row_acc / float(row_n))
	var m := 0.0
	for v in vals:
		m += v
	m /= float(max(vals.size(), 1))
	var s := 0.0
	for v in vals:
		s += (v - m) * (v - m)
	return sqrt(s / float(max(vals.size(), 1)))


func _initialize() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	var main: Node3D = load("res://scenes/main.tscn").instantiate()
	root.add_child(main)
	for i in 70:
		await process_frame
	var hud := main.get("hud") as CanvasLayer
	if hud:
		hud.visible = false
	var p: Player = main.get("player") as Player
	p.global_position = POSE
	if p.rig:
		p.rig.global_position = p.global_position
		p.rig.rotation.y = YAW + PI
		p.rig.visible = false
	p.yaw = YAW
	p.pitch = -0.02
	p.snap_camera()

	var we: WorldEnvironment = main.get("env_node") as WorldEnvironment
	var env := we.environment
	var ground: MeshInstance3D = main.find_child("Ground", true, false) as MeshInstance3D
	var mat := ground.material_override as ShaderMaterial

	await _snap("0_all")

	env.ssao_enabled = false
	env.ssil_enabled = false
	await _snap("1_no_ssao")
	env.ssao_enabled = true
	env.ssil_enabled = true

	# Micro height on the albedo only.
	var v := mat.duplicate() as ShaderMaterial
	v.set_shader_parameter("micro_albedo", 0.0)
	ground.material_override = v
	await _snap("2_no_micro_albedo")

	# Detail bands only.
	var d := mat.duplicate() as ShaderMaterial
	d.set_shader_parameter("detail_strength", 0.0)
	ground.material_override = d
	await _snap("3_no_detail_bands")

	# Both off: what is left is the zone colour, the lighting and the shadows.
	var b := mat.duplicate() as ShaderMaterial
	b.set_shader_parameter("micro_albedo", 0.0)
	b.set_shader_parameter("detail_strength", 0.0)
	ground.material_override = b
	await _snap("4_flat")

	# And the micro at half strength, which is the candidate replacement.
	var h := mat.duplicate() as ShaderMaterial
	h.set_shader_parameter("micro_albedo", 0.25)
	ground.material_override = h
	await _snap("5_micro_025")

	# The flat frame still has 2-4 m soft dark patches. With albedo terms gone the
	# only things left that can shade the floor are the two normal sources: the
	# atlas-derived base normal map and the micro bump.
	var n := mat.duplicate() as ShaderMaterial
	n.set_shader_parameter("normal_strength", 0.0)
	ground.material_override = n
	await _snap("6_no_base_normal")

	var mb := mat.duplicate() as ShaderMaterial
	mb.set_shader_parameter("micro_bump_depth", 0.0)
	ground.material_override = mb
	await _snap("7_no_micro_bump")

	var nb := mat.duplicate() as ShaderMaterial
	nb.set_shader_parameter("normal_strength", 0.0)
	nb.set_shader_parameter("micro_bump_depth", 0.0)
	nb.set_shader_parameter("micro_albedo", 0.0)
	nb.set_shader_parameter("detail_strength", 0.0)
	ground.material_override = nb
	await _snap("8_bare")

	# Still blotchy with every material term off. The sun casts a 1.2:1 shadow at
	# this elevation, so a 2-4 m dark patch on the road can simply be a building's
	# or a tree's shadow, softened by the 160 m shadow map. Turn the shadow off:
	# if the patches go, they were never a material bug at all.
	var sun: DirectionalLight3D = main.get("sun") as DirectionalLight3D
	sun.shadow_enabled = false
	await _snap("9_bare_noshadow")
	sun.shadow_enabled = true

	# The patches in the bare frame are streaky and diagonal - they follow the
	# view, not the map. On a flat, glossy plane that is the SKY being mirrored by
	# the specular lobe: a dark cloud becomes a dark 3 m streak lying on the road.
	# Rough 1.0 and specular 0 removes the lobe entirely; if the streaks go, the
	# ground was never the problem, its highlight was.
	var r := mat.duplicate() as ShaderMaterial
	r.set_shader_parameter("roughness_base", 1.0)
	ground.material_override = r
	await _snap("A_rough1")

	var s2 := mat.duplicate() as ShaderMaterial
	s2.set_shader_parameter("spec_amount", 0.0)
	ground.material_override = s2
	await _snap("B_spec0")

	# Neither the material nor the shadow owns the streaks, so the candidate list
	# is down to the screen-space effects and the sky. main.gd already records
	# that SSAO on this one huge flat quad "buys smudge rather than contact"; the
	# question is whether the smudge is exactly these streaks.
	env.ssao_enabled = false
	env.ssil_enabled = false
	await _snap("C_nossao")
	env.ssao_enabled = true
	env.ssil_enabled = true

	# Sky reflection on a rough dielectric plane: a dark cloud mirrored by the
	# ambient specular lobe is a 2-4 m dark patch on the road, and it moves with
	# the camera, not with the map.
	env.reflected_light_source = Environment.REFLECTION_SOURCE_DISABLED
	await _snap("D_noreflect")
	env.reflected_light_source = Environment.REFLECTION_SOURCE_BG

	env.fog_enabled = false
	await _snap("E_nofog")
	env.fog_enabled = true

	ground.material_override = mat
	quit(0)


func _snap(tag: String) -> void:
	for i in 8:
		await process_frame
	await RenderingServer.frame_post_draw
	var img: Image = root.get_texture().get_image()
	img.save_png(ProjectSettings.globalize_path(OUT.path_join(tag + ".png")))
	print("%-16s mean %.3f  blob %.3f" % [tag, _mean(img), _blobiness(img)])
