extends SceneTree
## Renders a GLB from four yaw angles and saves PNGs, so model facing and
## proportions can be checked by eye instead of inferred from bone maths.
##
## Usage: godot --path . --script scripts/render_probe.gd
## Reads MODELS below; writes shots/'<name>_<angle>.png'.

const MODELS := [
	"res://assets/people/mike_real.glb",
	"res://assets/people/mike.glb",
	"res://assets/people/eric.glb",
]

const ANGLES := [0.0, 90.0, 180.0, 270.0]
const OUT_DIR := "res://shots"

var _root: Node3D
var _cam: Camera3D
var _vp: SubViewport


func _initialize() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT_DIR))
	_root = Node3D.new()
	get_root().add_child(_root)

	var vp := SubViewport.new()
	vp.size = Vector2i(700, 900)
	vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	vp.transparent_bg = false
	vp.own_world_3d = true
	get_root().add_child(vp)
	_vp = vp
	# models must live inside the viewport's world or the camera cannot see them
	_root.reparent(vp)

	var cam := Camera3D.new()
	cam.fov = 40
	vp.add_child(cam)
	_cam = cam

	var env := WorldEnvironment.new()
	var e := Environment.new()
	e.background_mode = Environment.BG_COLOR
	e.background_color = Color(0.32, 0.36, 0.40)
	e.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	e.ambient_light_color = Color(0.75, 0.78, 0.82)
	e.ambient_light_energy = 1.2
	env.environment = e
	vp.add_child(env)

	var key := DirectionalLight3D.new()
	key.rotation_degrees = Vector3(-38, 32, 0)
	key.light_energy = 1.6
	key.shadow_enabled = false
	vp.add_child(key)

	for path in MODELS:
		var ps: PackedScene = load(path)
		if ps == null:
			print("LOAD-FAIL ", path)
			continue
		var inst: Node3D = ps.instantiate()
		_root.add_child(inst)
		var box := _bounds(inst)
		var tag := String(path.get_file().get_basename())
		print("%s bounds=%s" % [tag, box])
		# frame the whole figure: centre on the box, orbit at eye height
		var c := box.get_center()
		var h := box.size.y
		for a in ANGLES:
			var yaw := deg_to_rad(a)
			var dist := maxf(h * 2.0, 3.0)
			var cam_pos := Vector3(c.x + sin(yaw) * dist, c.y + h * 0.12, c.z + cos(yaw) * dist)
			cam.position = cam_pos
			cam.look_at(Vector3(c.x, c.y, c.z), Vector3.UP)
			await _settle()
			_save("%s_%03d.png" % [tag, int(a)])
		inst.queue_free()
		await _settle()
	quit()


func _settle() -> void:
	for i in 4:
		await process_frame
	RenderingServer.force_draw(true)
	await process_frame
	await process_frame


func _save(file: String) -> void:
	var img: Image = _vp.get_texture().get_image()
	if img == null:
		print("no image")
		return
	img.save_png(ProjectSettings.globalize_path(OUT_DIR.path_join(file)))


func _bounds(n: Node) -> AABB:
	var out := AABB()
	var first := true
	for mi in n.find_children("*", "MeshInstance3D", true, false):
		var m := mi as MeshInstance3D
		if m.skin == null:
			continue
		var a: AABB = m.get_aabb()
		if first:
			out = a
			first = false
		else:
			out = out.merge(a)
	if first:
		for mi in n.find_children("*", "MeshInstance3D", true, false):
			var a2: AABB = (mi as MeshInstance3D).get_aabb()
			if first:
				out = a2
				first = false
			else:
				out = out.merge(a2)
	return out