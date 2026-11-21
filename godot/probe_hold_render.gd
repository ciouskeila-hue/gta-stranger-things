extends SceneTree
## Render the resolved carry pose and the finger curl. Geometry says the wrists
## are inside reach; only pixels say whether the pose looks like a person.

const OUT := "res://shots/hold"


func _initialize() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	var vp := SubViewport.new()
	vp.size = Vector2i(900, 780)
	vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	vp.own_world_3d = true
	get_root().add_child(vp)
	# `_initialize()` runs BEFORE the SceneTree has entered the tree, so anything
	# asking for a `global_transform` on the first frame gets
	# "Condition !is_inside_tree() is true" and an IDENTITY transform — which
	# silently parks the gun at the origin instead of in the hands. Wait one frame
	# so the viewport is genuinely in the tree before building anything.
	await process_frame
	var env := WorldEnvironment.new()
	var e := Environment.new()
	e.background_mode = Environment.BG_COLOR
	e.background_color = Color(0.10, 0.11, 0.13)
	e.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	e.ambient_light_color = Color(0.62, 0.64, 0.7)
	e.ambient_light_energy = 1.1
	env.environment = e
	vp.add_child(env)
	var sun := DirectionalLight3D.new()
	sun.rotation = Vector3(deg_to_rad(-38), deg_to_rad(25), 0)
	sun.light_energy = 1.5
	vp.add_child(sun)
	var cam := Camera3D.new()
	cam.fov = 34.0
	vp.add_child(cam)

	for id in ["hopper", "eleven", "mike"]:
		var r := Rig.new()
		vp.add_child(r)
		r.build(id)
		# The rig's face is local +Z and the camera sits on +Z looking back, so a
		# zero yaw shows the FRONT. Rotating by PI shows the back, which is what
		# the first version of this render did — every "front" shot was his spine.
		r.rotation.y = 0.0
		var w := Weapon.new()
		vp.add_child(w)
		w.equip("shotgun")
		var rg: Dictionary = r.arm_geo.get("r", {})
		var chest: float = (rg.get("root", Vector3.ZERO) as Vector3).y
		r.hold_on = true
		r._hold_blend = 1.0
		r._curl_r = 0.85
		r._curl_l = 0.85 if w.fore_point != Vector3.ZERO else 0.0
		# Follow the REAL frame order: rig first so `body_shift` exists, then the
		# weapon against that torso offset, then the rig again so the arms solve
		# to the final grip. A single place() before any animate() leaves the gun
		# at rest torso height while the hands drop with the pelvis, which is
		# exactly the 7 cm gap the first render showed as "hands under the barrel".
		for i in 24:
			r.animate(1.0 / 60.0, 0.0, false)
			w.place(r, chest, 0.0, r.height / 1.80)
			r.hold_r = w.grip_point
			r.hold_l = w.fore_point
			r.hold_roll = w.aim_dir
			await process_frame
		print("%s  hold_l=%s  curl_l=%.2f" % [
			id, "SET" if w.fore_point != Vector3.ZERO else "none", r._curl_l])
		var look := Vector3(0, r.height * 0.62, 0)
		var d := 2.6 * (r.height / 1.80)
		var bearings := {
			"q": Vector3(-0.85, 0.25, 1.0).normalized(),
			"front": Vector3(0, 0.10, 1.0).normalized(),
			"side": Vector3(1.0, 0.12, 0.05).normalized(),
		}
		for tag in bearings.keys():
			cam.global_position = look + (bearings[tag] as Vector3) * d
			cam.look_at(look, Vector3.UP)
			for i in 3:
				await process_frame
			await RenderingServer.frame_post_draw
			var img := vp.get_texture().get_image()
			if img:
				img.save_png(ProjectSettings.globalize_path(
					OUT.path_join("%s_%s.png" % [id, tag])))
				print("   shot %s_%s" % [id, tag])
		# Close-up on each hand: the only honest test of a grip is pixels at the
		# palm, where a 9-degree splay and a 40-degree splay look alike from
		# 2.6 m away.
		for tag in ["hand_l", "hand_r"]:
			var fp: Vector3 = r.hold_l if tag == "hand_l" else r.hold_r
			if fp == Vector3.ZERO:
				continue
			cam.global_position = fp + Vector3(-0.26, 0.14, 0.26)
			cam.look_at(fp, Vector3.UP)
			for i in 4:
				await process_frame
			await RenderingServer.frame_post_draw
			var hi := vp.get_texture().get_image()
			if hi:
				hi.save_png(ProjectSettings.globalize_path(
					OUT.path_join("%s_%s.png" % [id, tag])))
				print("   shot %s_%s" % [id, tag])
		r.queue_free()
		w.queue_free()
		for i in 4:
			await process_frame
	print("done")
	quit()