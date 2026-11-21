extends SceneTree
## Render each tree GLB on its own, close up, with the same leaf-material path
## the world builder uses. The forest in the town shots reads as bare black
## sticks with specks, and a tree 60 m away in a haze cannot say why.
##
## Two framings per tree: a full-body 3/4 and a close-up of the crown, so the
## foliage cards can be judged at the size they are actually seen.
##
## Output: shots/trees/<name>_full.png, <name>_crown.png

const OUT := "res://shots/trees"
const DIR := "res://assets/trees"


func _initialize() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	var env := WorldEnvironment.new()
	var e := Environment.new()
	e.background_mode = Environment.BG_SKY
	var sky := Sky.new()
	var sm := ProceduralSkyMaterial.new()
	sm.sky_top_color = Color(0.42, 0.55, 0.68)
	sm.sky_horizon_color = Color(0.72, 0.78, 0.80)
	sky.sky_material = sm
	e.sky = sky
	e.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	e.ambient_light_energy = 1.05
	e.tonemap_mode = Environment.TONE_MAPPER_ACES
	env.environment = e
	root.add_child(env)

	var sun := DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-52, 38, 0)
	sun.light_energy = 1.55
	sun.shadow_enabled = true
	root.add_child(sun)

	var cam := Camera3D.new()
	cam.fov = 45.0
	cam.far = 4000.0
	root.add_child(cam)
	cam.current = true

	for nm in ["fir_tree", "tree_broad"]:
		var ps: PackedScene = load(DIR.path_join(nm + ".glb"))
		if ps == null:
			print("load failed " + nm)
			continue
		var inst := ps.instantiate()
		root.add_child(inst)
		for i in 4:
			await process_frame
		var box := _aabb(inst)
		var c := box.get_center()
		var sz := box.size
		print("%s: %.2f x %.2f x %.2f  centre y=%.2f  mats=%s"
				% [nm, sz.x, sz.y, sz.z, c.y, ", ".join(_mat_names(inst))])

		var radius: float = maxf(sz.length() * 0.5, 0.01)
		var dist: float = radius / sin(deg_to_rad(cam.fov * 0.5)) * 1.1
		cam.global_position = c + Vector3(0.8, 0.25, 0.8).normalized() * dist
		cam.look_at(c, Vector3.UP)
		for i in 4:
			await process_frame
		_img(OUT.path_join(nm + "_full.png"))

		# Crown close-up: frame the top 40% of the tree from 3.5 m away.
		var top := Vector3(c.x, box.position.y + sz.y * 0.78, c.z)
		cam.global_position = top + Vector3(2.4, 0.6, 2.4)
		cam.look_at(top, Vector3.UP)
		for i in 3:
			await process_frame
		_img(OUT.path_join(nm + "_crown.png"))

		inst.queue_free()
		for i in 2:
			await process_frame
	print("DONE")
	quit(0)


func _img(path: String) -> void:
	var im: Image = root.get_texture().get_image()
	im.save_png(ProjectSettings.globalize_path(path))


func _mat_names(n: Node) -> Array[String]:
	var out: Array[String] = []
	var stack: Array[Node] = [n]
	while not stack.is_empty():
		var cur: Node = stack.pop_back()
		if cur is MeshInstance3D and (cur as MeshInstance3D).mesh != null:
			var m: Mesh = (cur as MeshInstance3D).mesh
			for si in m.get_surface_count():
				var mat := m.surface_get_material(si)
				if mat is StandardMaterial3D:
					var sm := mat as StandardMaterial3D
					out.append("%s(tr=%d,cut=%.2f)" % [sm.resource_name, sm.transparency,
							sm.alpha_scissor_threshold])
		for ch in cur.get_children():
			stack.append(ch)
	return out


func _aabb(n: Node) -> AABB:
	var acc := AABB()
	var have := false
	var stack: Array[Node] = [n]
	while not stack.is_empty():
		var cur: Node = stack.pop_back()
		if cur is MeshInstance3D and (cur as MeshInstance3D).mesh != null:
			var mi := cur as MeshInstance3D
			var b: AABB = mi.global_transform * mi.get_aabb()
			if not have:
				acc = b
				have = true
			else:
				acc = acc.merge(b)
		for ch in cur.get_children():
			stack.append(ch)
	return acc if have else AABB()