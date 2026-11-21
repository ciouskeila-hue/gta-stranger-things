extends SceneTree
## Why do the LEGS read as solid black in the game?
##
## `shots/legs/mike_fixed_stand_front.png` shows a pair of jeans with no visible
## shading at all — silhouettes, not trousers — while the road, the shoes and the
## shirts are all correctly exposed. Either the denim's albedo is near zero or the
## light simply is not reaching it. Those need different fixes, so this measures
## both:
##
##   A  the rendered luminance of a jeans crop, with the game's own lighting
##   B  the same crop with ambient forced to 2.0 — if it rises, it is lighting
##   C  the material's albedo colour and whether it has a texture, and the mean
##      luminance of that texture's pixels
##
##   & $g --path <proj> -s probe_leg_dark.gd [rig_id]

const OUT := "res://shots/legdark"

var _who := "mike_fixed"


func _initialize() -> void:
	var a := OS.get_cmdline_user_args()
	if a.size() > 0:
		_who = String(a[0])
	await _run()
	quit()


func _run() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	var vp := SubViewport.new()
	vp.size = Vector2i(600, 700)
	vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	vp.own_world_3d = true
	get_root().add_child(vp)
	var main: Node3D = (load("res://scenes/main.tscn") as PackedScene).instantiate()
	vp.add_child(main)
	for i in 40:
		await process_frame
	main.call("freeze_quality", 0.95, 2)
	main.set_process(false)
	var hud = main.get("hud")
	if hud != null:
		hud.visible = false
	var combat = main.get("combat")
	if combat != null:
		combat.set("weapon", null)
		combat.call("_retire_weapon")
	if String(main.player.rig.rig_id) != _who:
		main.call("_swap_hero", _who)
		for i in 16:
			await process_frame
	var rig: Node3D = main.player.rig
	rig.call("stop_mocap")
	rig.hold_on = false
	var h := float(rig.get("height"))
	for i in 20:
		rig.call("animate", 1.0 / 60.0, 0.0, false, "")
	var cam: Camera3D = main.get("camera") as Camera3D
	cam.set_meta("locked", true)
	cam.near = 0.005
	cam.far = 30.0
	cam.fov = 38.0
	var feet: Vector3 = rig.global_position
	var fwd: Vector3 = rig.skel.global_transform.basis.z
	fwd.y = 0.0
	fwd = fwd.normalized()
	var at := feet + Vector3(0, h * 0.25, 0)
	cam.global_position = at + fwd * 0.90
	cam.look_at(at, Vector3.UP)
	rig.call("place_fill_light", cam.global_position)
	for i in 4:
		await process_frame
	var we: WorldEnvironment = main.get("world_env") as WorldEnvironment
	if we == null:
		for c in main.get_children():
			if c is WorldEnvironment:
				we = c
				break
	if we != null and we.environment != null:
		print("ambient source=%d energy=%.3f color=%s" % [
			we.environment.ambient_light_source, we.environment.ambient_light_energy,
			str(we.environment.ambient_light_color)])
	var fill: OmniLight3D = rig.get("fill_light") as OmniLight3D
	if fill != null:
		print("fill energy=%.2f range=%.2f cull=%d visible=%s pos=%s" % [
			fill.light_energy, fill.omni_range, fill.light_cull_mask, str(fill.visible),
			str(fill.global_position)])
	print("A_shipped   " + _stats(vp, await _grab(vp)))
	if we != null and we.environment != null:
		# AMBIENT_SOURCE_SKY derives the ambient term from the skydome, and the first
		# attempt changed only `ambient_light_energy`, which produced a byte-identical
		# frame — so that A/B proved nothing. Switch the SOURCE as well, exactly as
		# `probe_specks.gd` does, and give the renderer more than 4 frames, before
		# concluding anything about whether light can rescue the denim.
		var src0: int = we.environment.ambient_light_source
		var col0: Color = we.environment.ambient_light_color
		we.environment.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
		we.environment.ambient_light_color = Color(1, 1, 1)
		we.environment.ambient_light_energy = 2.0
		for i in 30:
			await process_frame
		print("B_amb_color2.0   " + _stats(vp, await _grab(vp)))
		we.environment.ambient_light_energy = 0.78
		for i in 30:
			await process_frame
		print("C_amb_color0.78  " + _stats(vp, await _grab(vp)))
		we.environment.ambient_light_source = src0
		we.environment.ambient_light_color = col0
		we.environment.ambient_light_energy = 0.78
		for i in 20:
			await process_frame
	# --- D: the rig's own lamp, raised. It is already restricted to the hero by
	# `light_cull_mask`, so unlike ambient it touches ONLY the character.
	if fill != null:
		var e0: float = fill.light_energy
		for e in [6.0, 9.0, 13.0]:
			fill.light_energy = e
			for i in 12:
				await process_frame
			print("D_fill_%.0f      %s" % [e, _stats(vp, await _grab(vp))])
		fill.light_energy = e0
	# --- C: the material itself -------------------------------------------
	var meshes: Array = []
	_collect(rig, meshes)
	for mi in meshes:
		var m: MeshInstance3D = mi
		if m.mesh == null:
			continue
		for s in m.mesh.get_surface_count():
			var mat: Material = m.mesh.surface_get_material(s)
			if mat == null and m.get_surface_override_material_count() > s:
				mat = m.get_surface_override_material(s)
			if not (mat is BaseMaterial3D):
				print("  surf %d  material %s (not BaseMaterial3D)" % [s, str(mat)])
				continue
			var bm: BaseMaterial3D = mat
			var line := "  surf %d  albedo=%s  shading=%d" % [s, str(bm.albedo_color), bm.shading_mode]
			var tex: Texture2D = bm.albedo_texture
			if tex != null:
				var img: Image = tex.get_image()
				if img != null:
					if img.is_compressed():
						img.decompress()
					img.convert(Image.FORMAT_RGBA8)
					# STEP MUST BE PER AXIS. The first version computed one step from
					# width*height/4000, which on a 4096x4096 texture is 4194 — larger
					# than the image — so `range(0, 4096, 4194)` sampled ONE pixel and
					# reported min == mean == max. That read as "the texture is a flat
					# black fill", which would have been a fabricated fact.
					var acc := 0.0
					var lo := 1.0
					var hi := 0.0
					var cnt := 0
					var sx := maxi(1, img.get_width() / 64)
					var sy := maxi(1, img.get_height() / 64)
					for yy in range(0, img.get_height(), sy):
						for xx in range(0, img.get_width(), sx):
							var c := img.get_pixel(xx, yy)
							var l := c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722
							acc += l
							lo = minf(lo, l)
							hi = maxf(hi, l)
							cnt += 1
					line += "  tex %dx%d samples=%d mean_luma=%.3f min=%.3f max=%.3f" % [
						img.get_width(), img.get_height(), cnt,
						acc / maxf(float(cnt), 1.0), lo, hi]
			else:
				line += "  no texture"
			print(line)
	quit()


func _grab(vp: SubViewport) -> Image:
	await RenderingServer.frame_post_draw
	await RenderingServer.frame_post_draw
	var img: Image = vp.get_texture().get_image()
	return img


## Luminance of the central leg region, plus how much of it is pure black.
func _stats(vp: SubViewport, img: Image) -> String:
	if img == null:
		return "no image"
	img.save_png(ProjectSettings.globalize_path(OUT.path_join("%s_legs.png" % _who)))
	var acc := 0.0
	var n := 0
	var black := 0
	var hi := 0.0
	for y in range(int(img.get_height() * 0.20), int(img.get_height() * 0.75)):
		for x in range(int(img.get_width() * 0.30), int(img.get_width() * 0.70)):
			var c := img.get_pixel(x, y)
			var l := c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722
			acc += l
			hi = maxf(hi, l)
			if l < 0.02:
				black += 1
			n += 1
	return "mean=%.4f max=%.4f pureblack=%.1f%%" % [
		acc / maxf(float(n), 1.0), hi, 100.0 * float(black) / maxf(float(n), 1.0)]


func _collect(n: Node, out: Array) -> void:
	if n is MeshInstance3D and (n as MeshInstance3D).skin != null:
		out.append(n)
	for c in n.get_children():
		_collect(c, out)