extends SceneTree
## Measures the weapon hold for real: where the hands end up, where the gun ends
## up, and whether either is inside the camera's view frustum. Written after
## weapon_shotgun.png came back with the hero's arms plainly hanging, even though
## the log said hold_on was true.

var _vp: SubViewport
var _main: Node3D


func _initialize() -> void:
	_vp = SubViewport.new()
	_vp.size = Vector2i(1280, 720)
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
	var rig: Node3D = p.rig
	print("hero=", rig.rig_id, " height=", rig.height, " scale=", rig.scale)
	print("arm_geo r=", rig.arm_geo.get("r"), " l=", rig.arm_geo.get("l"))
	print("camera pos=", _main.camera.global_position, " yaw=", p.yaw, " pitch=", p.pitch)
	print("rig pos=", rig.global_position, " yaw=", rig.rotation.y)

	# Drive the hold by hand and let the rig solve it.
	c.weapon.equip("shotgun")
	for i in 40:
		await process_frame
	print("hold_on=", rig.hold_on, " blend=", rig._hold_blend)
	print("hold_r=", rig.hold_r, " hold_l=", rig.hold_l)
	print("weapon pos=", c.weapon.global_position, " visible=", c.weapon.visible,
		" muzzle=", c.weapon.muzzle_point)

	var skel: Skeleton3D = _find_skel(rig)
	if skel:
		for b in ["hand_r", "hand_l", "head"]:
			var idx: int = skel.find_bone(b)
			if idx >= 0:
				var gx: Transform3D = skel.global_transform * skel.get_bone_global_pose(idx)
				print("bone %s world=%s" % [b, gx.origin])

	# Where do the gun and the hands land on screen?
	var cam: Camera3D = _main.camera
	for tag in ["weapon", "hold_r_world", "hold_l_world"]:
		var w: Vector3
		if tag == "weapon":
			w = c.weapon.global_position + c.weapon.global_transform.basis * Vector3(0, 0, 0.30)
		elif tag == "hold_r_world":
			w = rig.global_transform * rig.hold_r
		else:
			w = rig.global_transform * rig.hold_l
		var sp: Vector2 = cam.unproject_position(w)
		var behind: bool = cam.is_position_behind(w)
		print("%s world=%s screen=%s behind=%s" % [tag, w, sp, behind])

	var img := _vp.get_texture().get_image()
	img.save_png(ProjectSettings.globalize_path("res://shots/combat/probe_hold.png"))
	quit()


func _find_skel(n: Node) -> Skeleton3D:
	if n is Skeleton3D:
		return n
	for ch in n.get_children():
		var r := _find_skel(ch)
		if r:
			return r
	return null