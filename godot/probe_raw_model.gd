extends SceneTree
## The decisive test: render each model with NO rig code on top.
##
## rig.gd poses bones, installs a jaw, curls fingers and places the arms. If a
## model looks wrong here — instantiated straight from its GLB, added to a
## SubViewport, nothing else — the defect is in the asset. If it looks fine here
## and wrong in the game, the defect is in rig.gd, and this probe is the control
## that proves it.
##
##   & $g --path <proj> -s probe_raw_model.gd

const OUT := "res://shots/rawmodel"
const MODELS := {
	"mike": "res://assets/people/mike_fixed.glb",
	"mike_og": "res://assets/people/mike.glb",
	"hopper": "res://assets/people/eric.glb",
	"eleven": "res://assets/people/claudia.glb",
	"carla": "res://assets/people/carla.glb",
}


func _initialize() -> void:
	await _run()
	quit()


func _run() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	var vp := SubViewport.new()
	vp.size = Vector2i(420, 720)
	vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	vp.own_world_3d = true
	get_root().add_child(vp)
	# A lamp of our own: the game's sun lives on lmb_asphalt_w3, and nothing here
	# may depend on it.
	var env := WorldEnvironment.new()
	var e := Environment.new()
	e.background_mode = Environment.BG_COLOR
	e.background_color = Color(0.16, 0.18, 0.22)
	e.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	e.ambient_light_color = Color(0.55, 0.6, 0.7)
	e.ambient_light_energy = 1.0
	env.environment = e
	vp.add_child(env)
	var key := DirectionalLight3D.new()
	key.rotation = Vector3(deg_to_rad(-35), deg_to_rad(35), 0)
	key.light_energy = 1.6
	vp.add_child(key)
	var cam := Camera3D.new()
	cam.fov = 34.0
	cam.near = 0.02
	vp.add_child(cam)

	for id in MODELS:
		var path := String(MODELS[id])
		if not ResourceLoader.exists(path):
			print("%s  MISSING %s" % [id, path])
			continue
		var ps := load(path) as PackedScene
		if ps == null:
			print("%s  will not load" % id)
			continue
		var root := Node3D.new()
		vp.add_child(root)
		var inst := ps.instantiate()
		root.add_child(inst)
		for i in 8:
			await process_frame
		var aabb := AABB()
		var first := true
		var sk: Skeleton3D = null
		var stack: Array = [inst]
		while not stack.is_empty():
			var n: Node = stack.pop_back()
			if n is Skeleton3D and sk == null:
				sk = n
			if n is MeshInstance3D:
				var mi: MeshInstance3D = n
				var b: AABB = mi.global_transform * mi.get_aabb()
				if first:
					aabb = b
					first = false
				else:
					aabb = aabb.merge(b)
			for c in n.get_children():
				stack.append(c)
		var mid := aabb.get_center()
		var h := maxf(aabb.size.y, 0.1)
		print("%s  aabb y=%.2f..%.2f  x=%.2f..%.2f  z=%.2f..%.2f  bones=%d" % [
			id, aabb.position.y, aabb.end.y, aabb.position.x, aabb.end.x,
			aabb.position.z, aabb.end.z, 0 if sk == null else sk.get_bone_count()])
		for bearing in [["front", 0.0], ["side", 1.5708], ["back", 3.1416]]:
			var nm := String(bearing[0])
			var a := float(bearing[1])
			var d := Vector3(0, 0, 1).rotated(Vector3.UP, a)
			cam.global_position = mid + d * (h * 1.9) + Vector3(0, h * 0.10, 0)
			cam.look_at(mid, Vector3.UP)
			await RenderingServer.frame_post_draw
			await RenderingServer.frame_post_draw
			var img: Image = vp.get_texture().get_image()
			if img:
				img.save_png(ProjectSettings.globalize_path(
					OUT.path_join("%s_%s.png" % [id, nm])))
		root.queue_free()
		await process_frame
	quit()