extends SceneTree
## Photograph the Mannequin that ships inside the animation library, playing its
## own clips. If this is a proper game body, it is the answer to the whole rig
## problem: the skeleton it animates IS the skeleton the clips were authored on,
## so there is no retargeting left to get wrong.
##
##   & $g --path <proj> -s probe_mannequin.gd

const OUT := "res://shots/mannequin"
const CLIPS := ["A_TPose", "Idle_No", "Walk_Carry", "Idle_TalkingPhone", "Yes",
	"Consume", "OverhandThrow", "Melee_Hook"]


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
	var env := WorldEnvironment.new()
	var e := Environment.new()
	e.background_mode = Environment.BG_COLOR
	e.background_color = Color(0.18, 0.19, 0.23)
	e.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	e.ambient_light_color = Color(0.6, 0.63, 0.7)
	e.ambient_light_energy = 1.2
	env.environment = e
	vp.add_child(env)
	var key := DirectionalLight3D.new()
	key.rotation = Vector3(deg_to_rad(-32), deg_to_rad(38), 0)
	key.light_energy = 1.9
	vp.add_child(key)
	var cam := Camera3D.new()
	cam.fov = 36.0
	cam.near = 0.02
	vp.add_child(cam)

	var ps := load("res://assets/anim/ual2.glb") as PackedScene
	var inst: Node3D = ps.instantiate()
	vp.add_child(inst)
	for i in 8:
		await process_frame
	var ap: AnimationPlayer = null
	for c in inst.find_children("*", "AnimationPlayer", true, false):
		ap = c
		break
	var meshes: Array = []
	_collect(inst, meshes)
	for mi in meshes:
		var m: MeshInstance3D = mi
		print("mesh %s material=%s" % [m.name,
			("none" if m.get_active_material(0) == null else String(m.get_active_material(0).resource_name))])

	for clip in CLIPS:
		if ap == null or not ap.has_animation(String(clip)):
			print("%s MISSING clip" % clip)
			continue
		ap.stop()
		ap.play(String(clip))
		ap.seek(0.55 * ap.get_animation(String(clip)).length, true)
		for i in 4:
			await process_frame
		var aabb := _bounds(inst)
		var mid := aabb.get_center()
		var h := maxf(aabb.size.y, 0.2)
		for bearing in [["front", 0.0], ["q34", 0.8]]:
			var a := float(bearing[1])
			var dir := Vector3(0, 0, 1).rotated(Vector3.UP, a)
			cam.global_position = mid + dir * (h * 1.6) + Vector3(0, h * 0.05, 0)
			cam.look_at(mid, Vector3.UP)
			await RenderingServer.frame_post_draw
			await RenderingServer.frame_post_draw
			var img: Image = vp.get_texture().get_image()
			if img:
				img.save_png(ProjectSettings.globalize_path(
					OUT.path_join("%s_%s.png" % [String(clip), String(bearing[0])])))
		print("%s  aabb y=%.2f..%.2f bones done" % [
			clip, aabb.position.y, aabb.end.y])
	quit()


func _bounds(n: Node) -> AABB:
	var out := AABB()
	var first := true
	var stack: Array = [n]
	while not stack.is_empty():
		var x: Node = stack.pop_back()
		if x is MeshInstance3D:
			var mi: MeshInstance3D = x
			var b: AABB = mi.global_transform * mi.get_aabb()
			if first:
				out = b
				first = false
			else:
				out = out.merge(b)
		for c in x.get_children():
			stack.append(c)
	return out


func _collect(n: Node, out: Array) -> void:
	if n is MeshInstance3D:
		out.append(n)
	for c in n.get_children():
		_collect(c, out)