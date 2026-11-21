extends SceneTree
## Ground truth for the pose-delta convention: render the same delta written
## four different ways and look at where the arm goes. The arithmetic in probes
## 5-10 disagreed with itself, so the answer is taken from pixels instead.
##
## What "correct" looks like: the character faces +Z (settled in facing_check),
## so a +X delta on the left arm should swing it FORWARD (toward the camera at
## +Z), and a +Z delta should raise it out to the side, staying in the XZ plane...

const MODEL := "res://assets/people/eric.glb"
const OUT := "res://shots/pose"
const VARIANTS := ["none", "Rb", "Rb_inv", "Rp", "Rp_inv", "local_X"]


func _initialize() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	var root := Node3D.new()
	get_root().add_child(root)

	var cam := Camera3D.new()
	cam.fov = 32
	root.add_child(cam)

	var env := WorldEnvironment.new()
	var e := Environment.new()
	e.background_mode = Environment.BG_COLOR
	e.background_color = Color(0.26, 0.30, 0.34)
	e.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	e.ambient_light_color = Color(0.82, 0.85, 0.9)
	e.ambient_light_energy = 1.5
	env.environment = e
	root.add_child(env)

	var key := DirectionalLight3D.new()
	key.rotation_degrees = Vector3(-35, 40, 0)
	key.light_energy = 1.6
	root.add_child(key)

	for v in VARIANTS:
		var inst: Node3D = load(MODEL).instantiate()
		root.add_child(inst)
		await process_frame
		var sk := _find(inst)
		if v != "none":
			_apply(sk, v)
			sk.force_update_all_bone_transforms()
		await process_frame
		# 3/4 view from the character's front-right, at chest height
		cam.look_at_from_position(Vector3(2.4, 1.55, 2.6), Vector3(0, 1.25, 0), Vector3.UP)
		for i in 4:
			await process_frame
		RenderingServer.force_draw(true)
		await process_frame
		var img := get_root().get_viewport().get_texture().get_image()
		if img:
			img.save_png(ProjectSettings.globalize_path(OUT.path_join("arm_%s.png" % v)))
			print("saved arm_%s.png" % v)
		inst.queue_free()
		await process_frame
	quit()


func _apply(sk: Skeleton3D, variant: String) -> void:
	var b := sk.find_bone("upperarm_l")
	var p := sk.get_bone_parent(b)
	var Rb := sk.get_bone_global_rest(b).basis
	var Rp := Basis()
	if p >= 0:
		Rp = sk.get_bone_global_rest(p).basis
	var D := Basis(Vector3(1, 0, 0), deg_to_rad(-70))
	var pose: Basis
	match variant:
		"Rb": pose = Rb * D * Rb.inverse()
		"Rb_inv": pose = Rb.inverse() * D * Rb
		"Rp": pose = Rp * D * Rp.inverse()
		"Rp_inv": pose = Rp.inverse() * D * Rp
		_: pose = D
	sk.set_bone_pose_rotation(b, pose.get_rotation_quaternion())


func _find(n: Node) -> Skeleton3D:
	if n is Skeleton3D:
		return n
	for c in n.get_children():
		var r := _find(c)
		if r:
			return r
	return null