extends SceneTree
## Two things the mouth has to get right at once:
##
##  1. The jaw rides the HEAD. A clip turning the head must carry the chin with
##     it; a jaw pinned to its rest position peels off the face.
##  2. The TIP still opens. `jaw_end` is what every measurement tool reads, so it
##     must follow the jaw's own rotation rather than a stale override.
##
## Both are geometric and measured in the HEAD's own frame, so a moving head does
## not count as drift on its own.
##
##   & $g --path <proj> --headless -s probe_jaw_follow.gd

func _initialize() -> void:
	var rig := Rig.new()
	get_root().add_child(rig)
	if not rig.build("eleven", null):
		print("FAIL build")
		quit()
		return
	var skel: Skeleton3D = rig.skel
	var head := skel.find_bone(rig.model_bone("head"))
	var jaw := skel.find_bone(rig.model_bone("jaw"))
	var tip := skel.find_bone("jaw_end")
	print("head=%d jaw=%d tip=%d" % [head, jaw, tip])

	rig.play_action("talk")
	rig._mc_want_blend = 1.0
	rig._mc_blend = 1.0
	for i in 30:
		rig.animate(1.0 / 60.0, 0.0, false, "")

	var ref := Vector3.ZERO
	var have_ref := false
	var drift := 0.0
	var tip_open := 0.0
	var base_tip_y := 0.0
	for f in 120:
		rig.animate(1.0 / 60.0, 0.0, true, "")
		var hb := skel.get_bone_global_pose(head).basis
		var hp := skel.get_bone_global_pose(head).origin
		var jp := skel.get_bone_global_pose(jaw).origin
		var inner: Vector3 = hb.inverse() * (jp - hp)
		if not have_ref:
			ref = inner
			have_ref = true
			base_tip_y = skel.get_bone_global_pose(tip).origin.y
		drift = maxf(drift, inner.distance_to(ref))
		tip_open = maxf(tip_open,
			absf(skel.get_bone_global_pose(tip).origin.y - base_tip_y))
	print("jaw hinge drift inside the head frame: %.2f mm" % (drift * 1000.0))
	print("jaw TIP travel while speaking:          %.2f mm" % (tip_open * 1000.0))
	print("jaw follows head: %s" % ("YES" if drift < 0.02 else "NO — chin detached"))
	print("tip opens:        %s" % ("YES" if tip_open > 0.004 else "NO — stale override"))
	quit()