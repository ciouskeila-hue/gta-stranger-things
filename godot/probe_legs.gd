extends SceneTree
## Photograph the legs at close range, standing and walking, for every rig.
##
## The numbers say "60 stretched edges remain on mike"; the only question that
## matters is whether a viewer can SEE them. This frames the shins/ankles from
## 0.9 m and saves both a standing and a mid-stride frame per character.
##
##   & $g --path <proj> -s probe_legs.gd [ids]

const OUT := "res://shots/legs"

var _ids := ["mike_fixed", "hopper", "carla", "eleven"]


func _initialize() -> void:
	var a := OS.get_cmdline_user_args()
	if a.size() > 0:
		_ids = []
		for x in a:
			_ids.append(String(x))
	await _run()
	quit()


func _run() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	var vp := SubViewport.new()
	vp.size = Vector2i(760, 820)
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
	for id in _ids:
		if String(main.player.rig.rig_id) != id:
			main.call("_swap_hero", id)
			for i in 16:
				await process_frame
		if combat != null:
			combat.set("weapon", null)
			combat.call("_retire_weapon")
		var rig: Node3D = main.player.rig
		rig.call("stop_mocap")
		rig.hold_on = false
		var h := float(rig.get("height"))
		var cam: Camera3D = main.get("camera") as Camera3D
		cam.set_meta("locked", true)
		cam.near = 0.005
		cam.far = 30.0
		cam.fov = 38.0
		var feet: Vector3 = rig.global_position
		var fwd: Vector3 = rig.skel.global_transform.basis.z
		fwd.y = 0.0
		fwd = fwd.normalized()
		var right := Vector3.UP.cross(fwd).normalized()
		# --- standing -----------------------------------------------------
		for i in 20:
			rig.call("animate", 1.0 / 60.0, 0.0, false, "")
		for spot in [["front", fwd], ["side", right], ["back", -fwd]]:
			var d: Vector3 = spot[1]
			var at := feet + Vector3(0, h * 0.22, 0)
			cam.global_position = at + d * 0.90
			cam.look_at(at, Vector3.UP)
			rig.call("place_fill_light", cam.global_position)
			for i in 3:
				await process_frame
			await _shot(vp, "%s_stand_%s" % [id, String(spot[0])])
		# --- walking ------------------------------------------------------
		for i in 40:
			rig.call("animate", 1.0 / 60.0, 2.0, false, "")
		for spot in [["front", fwd], ["side", right]]:
			var d2: Vector3 = spot[1]
			var at2 := feet + Vector3(0, h * 0.22, 0)
			cam.global_position = at2 + d2 * 0.95
			cam.look_at(at2, Vector3.UP)
			rig.call("place_fill_light", cam.global_position)
			for i in 3:
				await process_frame
			await _shot(vp, "%s_walk_%s" % [id, String(spot[0])])
		print("  %s h=%.2f" % [id, h])
	quit()


func _shot(vp: SubViewport, name_: String) -> void:
	await RenderingServer.frame_post_draw
	await RenderingServer.frame_post_draw
	await RenderingServer.frame_post_draw
	var img: Image = vp.get_texture().get_image()
	if img:
		img.save_png(ProjectSettings.globalize_path(OUT.path_join(name_ + ".png")))