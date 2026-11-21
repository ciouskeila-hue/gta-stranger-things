extends SceneTree
## Is the hero looking at his shoes during a scene?
##
## The solo framing photographs (`shots/solo/01_wide.png` … `03_close.png`) show
## the sheriff with his chin on his chest for the whole take. A cutscene built to
## show a face is worthless if the face is aimed at the ground, and the camera
## cannot fix it — the head is driven by whatever clip the rig is playing.
##
## So measure the head bone's own forward axis, in world space, over a run of
## frames, in three situations that share one rig:
##   idle   — standing in free roam, the follow camera running
##   solo   — the same rig inside a solo scene (m19, hopper)
##   pair   — the same rig inside a two-hander (m03, hopper + mike)
## `pitch` is the vertical component of the head's forward axis: 0 is level,
## negative is looking down. The 3/4 turn is removed by measuring the axis, not a
## projected point, so the number is the pose and not the camera.
##
##   & $g --path <proj> -s probe_head_pitch.gd

var _main: Node3D
var _dir: Director


func _initialize() -> void:
	await _run()
	quit()


func _run() -> void:
	_main = (load("res://scenes/main.tscn") as PackedScene).instantiate()
	get_root().add_child(_main)
	for i in 30:
		await process_frame
	get_root().size = Vector2i(640, 360)
	_main.call("freeze_quality", 0.45, 2)
	if bool(_main.get("night")):
		_main.call("_toggle_night")
	_dir = _main.get("director") as Director
	var story: Story = _main.get("story") as Story

	await _swap("hopper")

	# --- free roam ---------------------------------------------------------
	var roam: Array = []
	for i in 90:
		await process_frame
		roam.append(_pitch(_main.player.rig))
	_report("idle   ", roam)

	# --- solo scene --------------------------------------------------------
	var m19: Dictionary = story.by_id("m19")
	if not m19.is_empty():
		await _scene("solo   ", m19)

	# --- pair scene --------------------------------------------------------
	var m03: Dictionary = story.by_id("m03")
	if not m03.is_empty():
		await _scene("pair   ", m03)


func _swap(id: String) -> void:
	if String(_main.player.rig.rig_id) == id:
		return
	_main.call("_swap_hero", id)
	for i in 30:
		await process_frame


func _scene(label: String, m: Dictionary) -> void:
	var want := String(m.get("hero", ""))
	await _swap(want)
	_dir.call("run_scene", m, _main.player.rig)
	var vals: Array = []
	var hero_vals: Array = []
	var talk := 0
	for i in 900:
		await process_frame
		if not _dir.active:
			break
		var p := _pitch(_main.player.rig)
		vals.append(p)
		if bool(_dir.talking.get("hero", false)):
			hero_vals.append(p)
			talk += 1
		if _dir.other_rig and is_instance_valid(_dir.other_rig):
			pass
	_report(label, vals)
	if talk > 0:
		_report(label + " (hero speaking)", hero_vals)


## Vertical component of the head bone's forward axis, in world space.
## Every rig's face points along local +Z by this project's convention
## (`rig.rotation.y = atan2(...)` in director.gd turns a rig to face a point with
## the same sign convention), so a rotation applied to +Z by the head's global
## basis is the head's aim. Returns sin(pitch): 0 level, -1 straight down.
func _pitch(rig: Node3D) -> float:
	if rig == null or rig.skel == null:
		return 0.0
	var idx: int = rig.skel.find_bone(String(rig.call("_bn", "head")))
	if idx < 0:
		return 0.0
	rig.skel.force_update_all_bone_transforms()
	var skel: Skeleton3D = rig.skel
	var b: Basis = skel.get_bone_global_pose(idx).basis
	# get_bone_global_pose returns the pose in SKELETON space, so the world vector
	# is skel.basis * b.z — not rig.global_transform * b.z. The Rig node and its
	# Skeleton3D carry different transforms (the rig is the character's yaw, the
	# skeleton its import offset), and using the rig's basis measured the rig's
	# own facing rather than the head's pitch.
	var f: Vector3 = (b.z * skel.global_transform.basis).normalized()
	return f.y


func _report(label: String, vals: Array) -> void:
	if vals.is_empty():
		print("%s  no samples" % label)
		return
	var lo := 1e9
	var hi := -1e9
	var s := 0.0
	for v in vals:
		lo = minf(lo, float(v))
		hi = maxf(hi, float(v))
		s += float(v)
	var mean := s / float(vals.size())
	print("%s n=%3d  head-forward y: mean %+.3f  min %+.3f  max %+.3f  -> %s" % [
		label, vals.size(), mean, lo, hi, _verdict(mean)])


func _verdict(y: float) -> String:
	# sin(pitch): -0.17 is a 10-degree downward tilt, which still shows the eyes;
	# -0.35 is 20 degrees, at which the eyes are gone under the brow.
	if y > -0.17:
		return "OK (head up)"
	if y > -0.35:
		return "LOW (chin down ~10-20 deg)"
	return "BAD (looking at the ground)"
