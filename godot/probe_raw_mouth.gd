extends SceneTree
## Does the white tooth band exist in the RAW ASSET, before any rig code runs?
##
## `shots/mouth/*_rest.png` shows the crowd rigs with a jagged white band across
## the mouth at rest. Two candidates: the rig's jaw/lip work, or the asset itself.
## This loads the same .glb with NO rig, NO weights pass, NO animation, and frames
## the mouth from the same height fraction the rig probe uses (0.855 of body
## height above the feet), at the same lens distance. If the white band is in this
## picture it is authored into the model; if the mouth is closed here, rig.gd is
## producing it.
##
##   & $g --path <proj> -s probe_raw_mouth.gd [hopper carla eleven]

const MODELS := {
	"mike": "res://assets/people/mike_fixed.glb",
	"hopper": "res://assets/people/eric.glb",
	"carla": "res://assets/people/carla.glb",
	"eleven": "res://assets/people/claudia.glb",
}
const OUT := "res://shots/raw_mouth"

var _who := ["hopper", "carla", "eleven"]


func _initialize() -> void:
	var a := OS.get_cmdline_user_args()
	if a.size() > 0:
		_who = []
		for x in a:
			_who.append(String(x))
	await _run()
	quit()


func _run() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	var vp := SubViewport.new()
	vp.size = Vector2i(900, 700)
	vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	vp.own_world_3d = true
	get_root().add_child(vp)
	var we := WorldEnvironment.new()
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color(0.30, 0.34, 0.38)
	# Flat, bright, front-of-face ambient: this probe is about geometry, not
	# lighting, and a shadowed mouth cannot be read.
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(1, 1, 1)
	env.ambient_light_energy = 1.4
	we.environment = env
	vp.add_child(we)
	var sun := DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-25, 0, 0)
	sun.light_energy = 1.6
	vp.add_child(sun)
	var cam := Camera3D.new()
	vp.add_child(cam)
	for id in _who:
		for c in vp.get_children():
			if c is Node3D and not (c is Camera3D) and c != we and c != sun:
				c.queue_free()
		var inst: Node3D = (load(String(MODELS[id])) as PackedScene).instantiate()
		vp.add_child(inst)
		for i in 8:
			await process_frame
		var box := _bounds(inst)
		var lo: Vector3 = box[0]
		var hi: Vector3 = box[1]
		var h := hi.y - lo.y
		# Same fraction the rig probe uses, counted up from the model's own feet.
		var mouth := Vector3((lo.x + hi.x) * 0.5, lo.y + h * 0.88, (lo.z + hi.z) * 0.5)
		var fwd := Vector3(0, 0, 1)
		cam.fov = 20.0
		cam.near = 0.005
		cam.far = 20.0
		cam.global_position = mouth + fwd * 0.40
		cam.look_at(mouth, Vector3.UP)
		for i in 4:
			await process_frame
		print("%-9s h=%.3f mouth=%s" % [id, h, str(mouth)])
		await _shot(vp, "%s_mouth" % id)
		# and the whole head, for context
		cam.fov = 34.0
		cam.global_position = Vector3(mouth.x, lo.y + h * 0.93, mouth.z) + fwd * 0.62
		cam.look_at(Vector3(mouth.x, lo.y + h * 0.93, mouth.z), Vector3.UP)
		for i in 4:
			await process_frame
		await _shot(vp, "%s_head" % id)
	quit()


func _shot(vp: SubViewport, name_: String) -> void:
	await RenderingServer.frame_post_draw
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
		var ab: AABB = (mi as MeshInstance3D).get_aabb()
		var g: Transform3D = (mi as MeshInstance3D).global_transform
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