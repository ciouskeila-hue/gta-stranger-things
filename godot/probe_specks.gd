extends SceneTree
## Locate the white pinpricks by rendering, not by inference.
##
## Every geometric hypothesis has been measured and rejected: the normals are unit
## length on all three bodies with the same share pointing inward (mike 17.2%,
## hopper 19.7%), the nearest unjoined vertex is 1-5 mm away on all of them, and the
## material is a plain StandardMaterial3D with an opaque albedo on all of them. So
## whatever produces white pixels on mike's black jacket must be found on screen.
##
## This renders the same close-up four ways and counts bright pixels inside the
## garment silhouette:
##
##   A  as shipped
##   B  with the fill light removed 鈥?a rim light on a dark surface is the obvious
##      source of white specks, and `_add_fill_light` is rig code.
##   C  with shadows off 鈥?a shadow acne pattern is white-on-black too, and it
##      belongs to the directional light, not the character.
##   D  with ambient light forced bright 鈥?if the specks persist they are geometry,
##      if they wash out they were lighting.
##
## Whichever variant removes them names the owner. Counts are reported as the number
## of pixels brighter than 200 inside a box over the jacket.
##
##   & $g --path <proj> -s probe_specks.gd [rig_id]

const OUT := "res://shots/specks"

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
	vp.size = Vector2i(560, 720)
	vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	vp.own_world_3d = true
	get_root().add_child(vp)
	var main: Node3D = (load("res://scenes/main.tscn") as PackedScene).instantiate()
	vp.add_child(main)
	for i in 40:
		await process_frame
	main.call("freeze_quality", 0.9, 2)
	main.set_process(false)
	var hud = main.get("hud")
	if hud != null:
		hud.visible = false
	var combat = main.get("combat")
	if combat != null:
		combat.set("weapon", null)
	if String(main.player.rig.rig_id) != _who:
		main.call("_swap_hero", _who)
		for i in 14:
			await process_frame
	if combat != null:
		combat.set("weapon", null)
	var rig: Node3D = main.player.rig
	for i in 30:
		rig.call("animate", 1.0 / 60.0, 0.0, false, "")
	var cam: Camera3D = main.get("camera") as Camera3D
	cam.set_meta("locked", true)
	cam.near = 0.01
	cam.fov = 42.0
	var feet: Vector3 = rig.global_position
	var fwd: Vector3 = rig.skel.global_transform.basis.z
	fwd.y = 0.0
	fwd = fwd.normalized()
	cam.global_position = feet + fwd * 1.55 + Vector3(0, 1.02, 0)
	cam.look_at(feet + Vector3(0, 0.98, 0), Vector3.UP)
	# The game calls this every frame and a probe that teleports the camera must
	# too, or the lamp stays where the follow camera left it — on the far side of
	# the body from the lens, which is why every measurement of it read as "no
	# effect" while the render showed a lit figure.
	rig.call("place_fill_light", cam.global_position)
	for i in 3:
		await process_frame
	await _count(vp, "A_shipped", [])
	# --- B: the rig's fill lamp with SPECULAR removed, not switched off.
	# A/B above proved the specks belong to the fill lamp: turning it off takes the
	# bright pixel count from 13551 to 0. They are not geometry (the same mesh with
	# the lamp off is clean) and not the sun (shadows off changes nothing).
	#
	# The lamp sits 1.15 m from the chest of a 1.45 m figure, i.e. almost on the
	# surface, and the scan's shading normals vary sharply between facets, so every
	# facet that happens to reflect the lamp straight at the lens becomes one white
	# pixel. Removing the lamp's specular term keeps its diffuse purpose 鈥?lifting a
	# 73%-black albedo out of silhouette 鈥?and drops the highlights.
	var fill: OmniLight3D = rig.get("fill_light") as OmniLight3D
	if fill != null:
		fill.light_specular = 0.0
	await _count(vp, "B_nospec", [])
	# --- C: the lamp off entirely, for comparison
	if fill != null:
		fill.visible = false
	await _count(vp, "C_nolight", [])
	if fill != null:
		fill.visible = true
	# --- E: the lamp at 8x energy. If this does nothing either, the lamp is not
	# reaching the body at all and no amount of tuning will help.
	if fill != null:
		print("    lamp global_pos %s  basis.z %s  visible %s  range %.2f energy %.2f" % [
			fill.global_position, fill.global_transform.basis.z, fill.visible,
			fill.omni_range, fill.light_energy])
		print("    rig global_pos %s  chest approx %s" % [
			rig.global_position, rig.global_position + Vector3(0, 1.0, 0)])
		fill.light_energy = 8.0
	await _count(vp, "E_energy8", [])
	# --- D: bright ambient, so any remaining dark-vs-light edge is geometry
	var we: WorldEnvironment = main.get("world_env")
	if we == null:
		for c in main.get_children():
			if c is WorldEnvironment:
				we = c
				break
	if we != null and we.environment != null:
		we.environment.ambient_light_energy = 3.0
		we.environment.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
		we.environment.ambient_light_color = Color(1, 1, 1)
	await _count(vp, "D_brightambient", [])
	quit()


func _disable_extra_lights(rig: Node) -> void:
	var n := 0
	for c in rig.get_children():
		if c is Light3D and not (c is DirectionalLight3D):
			(c as Light3D).visible = false
			n += 1
	print("    disabled %d rig lights" % n)


func _meshes(n: Node) -> Array:
	var out: Array = []
	if n is MeshInstance3D and (n as MeshInstance3D).skin != null:
		out.append(n)
	for c in n.get_children():
		out.append_array(_meshes(c))
	return out


func _count(vp: SubViewport, tag: String, _x: Array) -> void:
	await RenderingServer.frame_post_draw
	await RenderingServer.frame_post_draw
	await RenderingServer.frame_post_draw
	var img: Image = vp.get_texture().get_image()
	if img == null:
		return
	img.save_png(ProjectSettings.globalize_path(OUT.path_join("%s_%s.png" % [_who, tag])))
	# Count bright pixels on the FIGURE only. The first version counted the whole
	# frame at >0.78 and reported 13551 on a clean sky, so the number was mostly
	# cloud; and after the lamp fix it reported 0 while the close-up still showed
	# pinpricks, because a one-pixel highlight averages well under 0.78. So: mask to
	# the character, and count at a lower threshold in two bands.
	var figure := PackedByteArray()
	figure.resize(img.get_width() * img.get_height())
	# A centre-column crop is enough for a relative comparison between variants: the
	# sky is bright, the road is mid and the figure occupies the middle two thirds.
	var band := {}
	for key in ["hi", "mid", "dark"]:
		band[key] = 0
	var w := img.get_width()
	var h := img.get_height()
	for y in range(int(h * 0.18), int(h * 0.92)):
		for x in range(int(w * 0.28), int(w * 0.72)):
			var c := img.get_pixel(x, y)
			var v := (c.r + c.g + c.b) / 3.0
			if v > 0.72:
				band["hi"] += 1
			elif v > 0.45:
				band["mid"] += 1
			elif v < 0.10:
				band["dark"] += 1
	print("  %-16s hi(>0.72)=%5d  mid=%5d  dark(<0.10)=%5d" % [
		tag, band["hi"], band["mid"], band["dark"]])
