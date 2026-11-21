extends SceneTree
## Rotate ONE arm bone on the raw GLB — no rig script, no IK, no animation — and
## render. If the jacket blows into wings here, the weights are authored that way
## and the fix belongs in the weight field. If it stays intact here but wings in
## the rig, the rig's own pose solve is rotating the arm into a place the asset was
## never weighted for, and the fix belongs in the pose solve.
##
##   & $g --path <proj> -s probe_asset_pose.gd mike

const MODELS := {
	"mike": "res://assets/people/mike_fixed.glb",
	"mike_real": "res://assets/people/mike_real.glb",
	"mike_old": "res://assets/people/mike.glb",
	"hopper": "res://assets/people/eric.glb",
	"carla": "res://assets/people/carla.glb",
	"eleven": "res://assets/people/claudia.glb",
}
const OUT := "res://shots/assetpose"

var _who := "mike"


func _initialize() -> void:
	if OS.get_cmdline_user_args().size() > 0:
		_who = String(OS.get_cmdline_user_args()[0])
	await _run()
	quit()


func _run() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	var vp := SubViewport.new()
	vp.size = Vector2i(420, 640)
	vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	vp.own_world_3d = true
	get_root().add_child(vp)
	var we := WorldEnvironment.new()
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color(0.30, 0.34, 0.38)
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(0.85, 0.85, 0.85)
	env.ambient_light_energy = 0.7
	we.environment = env
	vp.add_child(we)
	var sun := DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-40, 35, 0)
	sun.light_energy = 1.5
	vp.add_child(sun)
	var cam := Camera3D.new()
	vp.add_child(cam)
	cam.fov = 38.0
	cam.near = 0.02
	var inst: Node3D = (load(String(MODELS[_who])) as PackedScene).instantiate()
	vp.add_child(inst)
	for i in 6:
		await process_frame
	var sk := _skel(inst)
	sk.reset_bone_poses()
	var h := 1.45
	var mid := Vector3(0, h * 0.55, 0)
	cam.global_position = mid + Vector3(0, 0.12, 2.4)
	cam.look_at(mid, Vector3.UP)
	await _shot(vp, "%s_pose_0_rest" % _who)
	var ua_r := _find(sk, "upperarm", "r")
	var ua_l := _find(sk, "upperarm", "l")
	print("=== %s  upperarm_l=%d  upperarm_r=%d  bones=%d" % [
		_who, ua_l, ua_r, sk.get_bone_count()])
	if ua_r < 0:
		quit()
		return
	# Lift each upperarm in 30-degree steps about its own local Z, which is the axis
	# that swings a hanging arm forward in every rig this project has seen. Both
	# arms are lifted the same way so the jacket and the jeans show the same stress
	# the animation puts on them.
	for deg in [15, 30, 45, 60]:
		for idx in [ua_l, ua_r]:
			if idx < 0:
				continue
			var ax := Vector3(0, 0, 1)
			sk.set_bone_pose_rotation(idx,
				Quaternion(ax, deg_to_rad(float(deg))) * sk.get_bone_pose_rotation(idx))
		for i in 2:
			await process_frame
		await _shot(vp, "%s_pose_%d_deg" % [_who, int(deg)])
	quit()


func _find(sk: Skeleton3D, needle: String, side: String) -> int:
	for b in sk.get_bone_count():
		var n := String(sk.get_bone_name(b)).to_lower()
		if not n.contains(needle):
			continue
		if side == "l" and (n.ends_with("_l") or n.contains("left")):
			return b
		if side == "r" and (n.ends_with("_r") or n.contains("right")):
			return b
	return -1


func _shot(vp: SubViewport, name_: String) -> void:
	await RenderingServer.frame_post_draw
	await RenderingServer.frame_post_draw
	await RenderingServer.frame_post_draw
	var img: Image = vp.get_texture().get_image()
	if img:
		img.save_png(ProjectSettings.globalize_path(OUT.path_join(name_ + ".png")))


func _skel(n: Node) -> Skeleton3D:
	if n is Skeleton3D:
		return n
	for c in n.get_children():
		var r := _skel(c)
		if r:
			return r
	return null