extends SceneTree
## Render the GLB with NO rig code at all, next to the same model after the rig
## has touched it. If the shard is already in the first picture, it is authored
## into the asset and no amount of weight tuning will remove it; if it appears
## only in the second, the rig's own rebuild is what is tearing the mesh.
##
##   & $g --path <proj> -s probe_raw_glb.gd mike

const MODELS := {
	"mike": "res://assets/people/mike_fixed.glb",
	"hopper": "res://assets/people/eric.glb",
	"carla": "res://assets/people/carla.glb",
	"eleven": "res://assets/people/claudia.glb",
}
const OUT := "res://shots/raw"

var _who := "mike"


func _initialize() -> void:
	if OS.get_cmdline_user_args().size() > 0:
		_who = String(OS.get_cmdline_user_args()[0])
	await _run()
	quit()


func _run() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	var vp := SubViewport.new()
	vp.size = Vector2i(480, 720)
	vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	vp.own_world_3d = true
	get_root().add_child(vp)
	# A WorldEnvironment node, not `vp.world_3d.environment` — the viewport's world
	# does not exist until it has entered the tree, and assigning to a null world
	# aborted the probe before it could render anything.
	var we := WorldEnvironment.new()
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color(0.32, 0.36, 0.40)
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(0.9, 0.9, 0.9)
	env.ambient_light_energy = 0.6
	we.environment = env
	vp.add_child(we)
	var sun := DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-45, 40, 0)
	sun.light_energy = 1.4
	vp.add_child(sun)
	var cam := Camera3D.new()
	vp.add_child(cam)
	var inst: Node3D = (load(String(MODELS[_who])) as PackedScene).instantiate()
	vp.add_child(inst)
	for i in 6:
		await process_frame
	var box := _bounds(inst)
	print("%s raw bounds min %s max %s" % [_who, _str(box[0]), _str(box[1])])
	var mid: Vector3 = (box[0] + box[1]) * 0.5
	var span: float = maxf((box[1] - box[0]).x, maxf((box[1] - box[0]).y, (box[1] - box[0]).z))
	cam.fov = 35.0
	cam.near = 0.01
	cam.far = 50.0
	for row in [
		["front", Vector3(0, 0, 1)],
		["side", Vector3(1, 0, 0)],
		["back", Vector3(0, 0, -1)],
	]:
		var d: Vector3 = row[1]
		cam.global_position = mid + d * span * 1.9
		cam.look_at(mid, Vector3.UP)
		await _shot(vp, "%s_raw_%s" % [_who, String(row[0])])
	# And the same thing with the bones reset, in case the exporter left a pose on.
	var sk := _skel(inst)
	if sk:
		sk.reset_bone_poses()
		await _shot(vp, "%s_raw_rest" % _who)
	quit()


func _shot(vp: SubViewport, name_: String) -> void:
	await RenderingServer.frame_post_draw
	await RenderingServer.frame_post_draw
	var img: Image = vp.get_texture().get_image()
	if img:
		img.save_png(ProjectSettings.globalize_path(OUT.path_join(name_ + ".png")))


func _bounds(n: Node) -> Array:
	var lo := Vector3(1e9, 1e9, 1e9)
	var hi := Vector3(-1e9, -1e9, -1e9)
	var any := false
	for mi in _meshes(n):
		var ab: AABB = mi.get_aabb()
		var g: Transform3D = mi.global_transform
		for i in 8:
			var p: Vector3 = g * ab.get_endpoint(i)
			lo = lo.min(p)
			hi = hi.max(p)
			any = true
	if not any:
		return [Vector3.ZERO, Vector3.ONE]
	return [lo, hi]


func _meshes(n: Node) -> Array:
	var out: Array = []
	if n is MeshInstance3D:
		out.append(n)
	for c in n.get_children():
		out.append_array(_meshes(c))
	return out


func _skel(n: Node) -> Skeleton3D:
	if n is Skeleton3D:
		return n
	for c in n.get_children():
		var r := _skel(c)
		if r:
			return r
	return null


func _str(v: Vector3) -> String:
	return "(%.3f %.3f %.3f)" % [v.x, v.y, v.z]