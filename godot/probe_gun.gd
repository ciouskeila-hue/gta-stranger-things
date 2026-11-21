extends SceneTree
## Photograph the held weapon from four fixed bearings so the pose can be judged
## without guessing from one over-the-shoulder frame.

const OUT := "res://shots/gun"

var _vp: SubViewport
var _main: Node3D


func _initialize() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	_vp = SubViewport.new()
	_vp.size = Vector2i(900, 900)
	_vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	_vp.own_world_3d = true
	get_root().add_child(_vp)
	var ps: PackedScene = load("res://scenes/main.tscn")
	_main = ps.instantiate()
	_vp.add_child(_main)
	for i in 80:
		await process_frame

	var p: Player = _main.player
	var c: Combat = _main.combat
	var cam: Camera3D = _main.camera
	# Freeze the follow camera so the bearings below are the only thing moving.
	cam.set_meta("locked", true)
	p.pitch = -0.02

	for wid in ["revolver", "shotgun", "rifle"]:
		c.weapon.equip(wid)
		for i in 30:
			await process_frame
		var rig: Node3D = p.rig
		var focus: Vector3 = rig.global_position + Vector3(0, 0.95, 0)
		var fwd: Vector3 = rig.global_transform.basis.z
		fwd.y = 0
		fwd = fwd.normalized()
		var right: Vector3 = rig.global_transform.basis.x
		right.y = 0
		right = right.normalized()
		var views := {
			"front": fwd * 3.0 + Vector3(0, 0.10, 0),
			"side": right * 2.6 + Vector3(0, 0.15, 0),
			"back": -fwd * 3.0 + Vector3(0, 0.25, 0),
			"top": fwd * 1.2 + Vector3(0, 2.0, 0),
		}
		for v in views:
			cam.global_position = focus + (views[v] as Vector3)
			cam.look_at(focus, Vector3.UP)
			await process_frame
			await process_frame
			await RenderingServer.frame_post_draw
			var img := _vp.get_texture().get_image()
			img.save_png(ProjectSettings.globalize_path(OUT.path_join("%s_%s.png" % [wid, v])))
		print("shot ", wid, " hold_r=", rig.hold_r, " fore=", c.weapon.fore_point)
	print("done")
	quit()