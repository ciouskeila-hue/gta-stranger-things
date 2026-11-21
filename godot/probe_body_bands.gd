extends SceneTree
## Where does the body actually end, at the height the hand hangs at?
##
## `_measure_clearance` picks `_stand_x` by scanning the SKINNED MESH's outermost
## x over the band [shoulder.y - arm_len, shoulder.y]. On mike that band is
## 0.908-1.237 m, which is the WAIST. The wrist then lands at y ~0.92, which is
## the hips — a different, wider part of the body that the scan never sampled.
## So the clearance was measured against the narrowest part of the torso and
## applied at the widest part of the pelvis.
##
## This prints the mesh's real half-width in 2 cm height bands around the
## hanging hand, next to the wrist target x, so the miss is visible as a number
## instead of being argued about.

const RigClass = preload("res://scripts/rig.gd")

var _done := false

func _process(_d: float) -> bool:
	if _done:
		return true
	_done = true
	_run()
	return true

func _run() -> void:
	var rig = RigClass.new()
	rig.build("mike")
	root.add_child(rig)
	var pts: Array = rig._rest_silhouette()
	print("silhouette points: ", pts.size())
	if pts.is_empty():
		quit(1)
		return
	var g: Dictionary = rig.arm_geo["l"]
	var sh_y: float = float((g["root"] as Vector3).y)
	var arm_len: float = float(g["len"])
	print("shoulder y %.4f  arm_len %.4f  scan band y %.4f .. %.4f" % [
		sh_y, arm_len, sh_y - arm_len, sh_y])
	print("wrist target x from _stand_x = %.4f" % float(rig._stand_x["l"]))

	# Band-by-band: outermost +x for the LEFT side, both raw and over the band.
	print("\n%12s %10s" % ["y band", "max x"])
	var y := sh_y - arm_len - 0.20
	while y < sh_y + 0.06:
		var widest := 0.0
		for p in pts:
			var v: Vector3 = p as Vector3
			if v.y < y or v.y >= y + 0.02:
				continue
			if v.x > widest:
				widest = v.x
		if widest > 0.0:
			print("%6.3f-%6.3f %10.4f%s" % [y, y + 0.02, widest,
				"   <-- wrist hangs here" if absf(y - 0.92) < 0.03 else ""])
		y += 0.02

	# What the band actually used.
	var widest_band := 0.0
	for p in pts:
		var v: Vector3 = p as Vector3
		if v.y < sh_y - arm_len or v.y > sh_y:
			continue
		if v.x > widest_band:
			widest_band = v.x
	print("\nscan band widest x = %.4f  -> _stand_x = %.4f" % [
		widest_band, widest_band + 0.030 + float(g["palm"]) * 0.45])

	# And what the pelvis band wants.
	var widest_pelvis := 0.0
	for p in pts:
		var v: Vector3 = p as Vector3
		if v.y < 0.86 or v.y > 1.00:
			continue
		if v.x > widest_pelvis:
			widest_pelvis = v.x
	print("pelvis band 0.86-1.00 widest x = %.4f -> needs _stand_x = %.4f (+%.1f cm)" % [
		widest_pelvis, widest_pelvis + 0.030 + float(g["palm"]) * 0.45,
		(widest_pelvis - widest_band) * 100.0])
	quit(0)