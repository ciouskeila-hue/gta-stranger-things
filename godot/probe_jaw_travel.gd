extends SceneTree
## How far, in MILLIMETRES, does the jaw actually move the chin?
##
## The close-up `shots/mouth/hopper_talk.png` shows the mouth held wide open for a
## whole line, which is not how a person speaks — the gape has to be measured, not
## eyeballed, because at a 0.40 m lens distance a 1 cm opening fills half the
## frame. This prints, per rig:
##
##   jaw-tip travel between closed (0) and fully open (1), in mm
##   the lip seam's travel under the SAME driver, from the skinned mesh
##   what `_update_jaw` actually commands while speaking (min / mean / max)
##
## The lip seam is measured as the vertical distance between the lowest upper-lip
## vertex and the highest lower-lip vertex near the mouth midline, skinned — i.e.
## the visible hole, not a bone position.
##
##   & $g --path <proj> -s probe_jaw_travel.gd [ids]

var _ids := ["mike_fixed", "hopper", "carla", "eleven"]


func _initialize() -> void:
	var a := OS.get_cmdline_user_args()
	if a.size() > 0:
		_ids = []
		for x in a:
			_ids.append(String(x))
	await _run()
	quit()


func _run() -> void:
	var main: Node3D = (load("res://scenes/main.tscn") as PackedScene).instantiate()
	get_root().add_child(main)
	for i in 40:
		await process_frame
	main.call("freeze_quality", 0.5, 2)
	main.set_process(false)
	for id in _ids:
		if String(main.player.rig.rig_id) != id:
			main.call("_swap_hero", id)
			for i in 16:
				await process_frame
		var rig: Node3D = main.player.rig
		rig.call("stop_mocap")
		for i in 30:
			rig.call("animate", 1.0 / 60.0, 0.0, false, "")
		var sk: Skeleton3D = rig.get("skel") as Skeleton3D
		var h := float(rig.get("height"))
		var je := sk.find_bone("jaw_end")
		var jaw := sk.find_bone(String(rig.call("model_bone", "jaw")))
		var tip_closed := Vector3.ZERO
		var tip_open := Vector3.ZERO
		var gap_closed := 0.0
		var gap_open := 0.0
		rig.call("hold_jaw", 0.0)
		for i in 3:
			await process_frame
		if je >= 0:
			tip_closed = (sk.global_transform * sk.get_bone_global_pose(je)).origin
		gap_closed = _lip_seam(rig, h)
		rig.call("hold_jaw", 1.0)
		for i in 3:
			await process_frame
		if je >= 0:
			tip_open = (sk.global_transform * sk.get_bone_global_pose(je)).origin
		gap_open = _lip_seam(rig, h)
		# what the speech driver actually commands over 4 s
		var lo := 9.0
		var hi := -1.0
		var acc := 0.0
		var n := 0
		rig.call("stop_mocap")
		rig.call("play_action", "talk")
		for i in 240:
			rig.call("animate", 1.0 / 60.0, 0.0, true, "talk")
			var v := float(rig.get("_jaw"))
			lo = minf(lo, v)
			hi = maxf(hi, v)
			acc += v
			n += 1
		print("%-11s h=%.2f  jawtip travel %6.1f mm  lip seam closed %5.1f mm open %5.1f mm  |  speech _jaw min %.2f mean %.2f max %.2f" % [
			id, h, (tip_open - tip_closed).length() * 1000.0, gap_closed * 1000.0,
			gap_open * 1000.0, lo, acc / maxf(float(n), 1.0), hi])
		rig.call("hold_jaw", 0.0)
		rig.call("stop_mocap")
	quit()


## The LIP GAP, skinned, split by which side of the jaw the skin belongs to.
##
## A first version took the y-span of every vertex near the mouth and returned
## 87-117 mm on all four rigs, closed and open alike — it was measuring the whole
## chin and nose, not the seam. This splits the vertices by JAW WEIGHT: the lower
## lip and chin are the ones the jaw owns, the upper lip is the ones it does not.
## The gap is the distance between the two groups' facing edges, which is exactly
## what a camera sees, and it is zero when the lips touch.
func _lip_seam(rig: Node3D, h: float) -> float:
	var sk: Skeleton3D = rig.skel
	var meshes: Array = []
	_collect(rig, meshes)
	var mouth_y := rig.global_position.y + h * 0.88
	var jaw := sk.find_bone(String(rig.call("model_bone", "jaw")))
	var fwd: Vector3 = sk.global_transform.basis.z
	fwd.y = 0.0
	fwd = fwd.normalized()
	var seam_fwd := Vector3(rig.global_position.x, 0, rig.global_position.z) + fwd * (h * 0.05)
	var lo_lip := 9.0     # highest vertex of the jaw side
	var hi_lip := -9.0    # lowest vertex of the non-jaw side
	for mi in meshes:
		var m: MeshInstance3D = mi
		if m.mesh == null or m.skin == null:
			continue
		var arr: Array = m.mesh.surface_get_arrays(0)
		var verts: PackedVector3Array = arr[Mesh.ARRAY_VERTEX]
		var bones: PackedInt32Array = arr[Mesh.ARRAY_BONES]
		var wts: PackedFloat32Array = arr[Mesh.ARRAY_WEIGHTS]
		var nb := m.skin.get_bind_count()
		for v in verts.size():
			var rp: Vector3 = verts[v]
			# Tight window around the seam in REST space: the lips, not the chin,
			# the nose or the neck.
			if absf(rp.y - h * 0.88) > h * 0.012:
				continue
			if absf(rp.x) > h * 0.030:
				continue
			var acc := Vector3.ZERO
			var ws := 0.0
			var jw := 0.0
			for k in 4:
				var bi := int(bones[v * 4 + k])
				var w := float(wts[v * 4 + k])
				if w <= 0.0 or bi < 0 or bi >= nb or bi >= sk.get_bone_count():
					continue
				acc += (sk.get_bone_global_pose(bi) * m.skin.get_bind_pose(bi)) * rp * w
				ws += w
				if bi == jaw:
					jw += w
			if ws <= 1e-5:
				continue
			acc /= ws
			var world: Vector3 = m.global_transform * acc
			var d := Vector2(world.x - seam_fwd.x, world.z - seam_fwd.z).length()
			if d > h * 0.05:
				continue
			if jw > 0.5:
				lo_lip = minf(lo_lip, world.y)
			elif jw < 0.05:
				hi_lip = maxf(hi_lip, world.y)
	if lo_lip > 8.0 or hi_lip < -8.0:
		return -1.0
	return maxf(hi_lip - lo_lip, 0.0)


func _collect(n: Node, out: Array) -> void:
	if n is MeshInstance3D and (n as MeshInstance3D).skin != null:
		out.append(n)
	for c in n.get_children():
		_collect(c, out)