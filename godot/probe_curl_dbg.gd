extends SceneTree
## Render one hand at curl 0 vs curl 1, close up. This is the only honest test:
## the curl writes local pose rotations, and whether the SKIN follows is a
## pixel question. An earlier version of the curl silently wrote identity
## because it looked up an axis key that did not exist in the plan.

const OUT := "res://shots/curl"


func _initialize() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	var vp := SubViewport.new()
	vp.size = Vector2i(640, 640)
	vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	vp.own_world_3d = true
	get_root().add_child(vp)
	var env := WorldEnvironment.new()
	var e := Environment.new()
	e.background_mode = Environment.BG_COLOR
	e.background_color = Color(0.09, 0.10, 0.12)
	e.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	e.ambient_light_color = Color(0.75, 0.75, 0.78)
	e.ambient_light_energy = 1.3
	env.environment = e
	vp.add_child(env)
	var sun := DirectionalLight3D.new()
	sun.rotation = Vector3(deg_to_rad(-30), deg_to_rad(50), 0)
	sun.light_energy = 1.7
	vp.add_child(sun)
	var cam := Camera3D.new()
	cam.fov = 30.0
	vp.add_child(cam)

	for id in ["hopper", "eleven"]:
		var r := Rig.new()
		vp.add_child(r)
		r.build(id)
		for side in r.fingers.keys():
			var p: Dictionary = r.fingers[side]
			print("=== %s %s lateral=%s sign=%s chains=%d" % [
				id, side, str((p["lateral"] as Vector3).snapped(Vector3.ONE * 0.01)),
				str(p["sign"]), (p["chains"] as Array).size()])
			for c in p["chains"]:
				print("    joints=%d axes=%s" % [(c["joints"] as Array).size(),
					str((c["axes"] as Array).map(
						func(v): return (v as Vector3).snapped(Vector3.ONE * 0.01)))])
			var wrist := r.skel.global_transform * r.skel.get_bone_global_rest(
				int(p["hand"])).origin
			var mid: String = "middle_01_" + String(side)
			var aim: Vector3 = wrist
			if r.origin.has(mid):
				aim = r.skel.global_transform * (r.origin[mid] as Vector3)
			# Camera on the thumb side so the fingers are seen edge-on: a curl is
			# unmistakable from there.
			# Look at the BACK of the hand from 0.45 m: close enough to read the
			# knuckles, far enough that the fill light does not blow the skin white.
			# Pixel-identical curl shots earlier were a lighting artefact as much as
			# a rig one — at 0.12 m the whole frame was overexposed.
			var off := Vector3(-0.30, 0.16, 0.26) if side == "l" \
				else Vector3(0.30, 0.16, 0.26)
			cam.global_position = (wrist + aim) * 0.5 + off
			cam.look_at((wrist + aim) * 0.5, Vector3.UP)
			for label in [0.0, 1.0]:
				Humanoid.set_curl(r.skel, r.fingers, label)
				for i in 4:
					await process_frame
				await RenderingServer.frame_post_draw
				var img := vp.get_texture().get_image()
				var tag := "%s_%s_%d" % [id, side, int(label)]
				if img:
					img.save_png(ProjectSettings.globalize_path(OUT.path_join(tag + ".png")))
				print("   shot " + tag)
			Humanoid.set_curl(r.skel, r.fingers, 0.0)
		r.queue_free()
		for i in 4:
			await process_frame
	print("done")
	quit()