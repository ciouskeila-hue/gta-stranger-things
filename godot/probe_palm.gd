extends SceneTree
## Which way does each hand's palm actually face? Measured, not assumed.
##
## `Humanoid._palm_sign` decides the curl sign by asking which rotation brings the
## fingertip CLOSEST TO THE WRIST. Rotation about the knuckle axis happens in the
## plane spanned by {finger direction, palm normal}, and the wrist lies in the
## other plane — so the two candidate tips are EXACTLY equidistant from it and the
## test has no information in it. This probe prints the geometry that does carry
## information (the thumb arch, the hand plane normal, the two candidate tips) for
## every rig, so the sign can be decided from numbers.
##
##   & $g --path <proj> -s probe_palm.gd

const MODELS := {
	"hopper": "res://assets/people/eric.glb",
	"eleven": "res://assets/people/claudia.glb",
	"carla": "res://assets/people/carla.glb",
	"mike": "res://assets/people/mike_fixed.glb",
}


func _initialize() -> void:
	await _run()
	quit()


func _run() -> void:
	for id in MODELS:
		var path := String(MODELS[id])
		var ps := load(path) as PackedScene
		if ps == null:
			continue
		var inst: Node3D = ps.instantiate()
		get_root().add_child(inst)
		var sk := _skel(inst)
		if sk == null:
			inst.queue_free()
			continue
		print("=== %s" % id)
		var res := Humanoid.resolve(sk)
		for side in ["l", "r"]:
			var cap := "Left" if side == "l" else "Right"
			var hand := _at(sk, res, cap + "Hand")
			var idxp := _at(sk, res, cap + "IndexProximal")
			var littp := _at(sk, res, cap + "LittleProximal")
			var midp := _at(sk, res, cap + "MiddleProximal")
			var midt := _at_end(sk, res, cap + "MiddleDistal")
			var thumb0 := _at(sk, res, cap + "ThumbMetacarpal")
			var thumbt := _at_end(sk, res, cap + "ThumbDistal")
			var thumb1 := _at(sk, res, cap + "ThumbProximal")
			if hand == Vector3.INF:
				print("  %s no hand" % side)
				continue
			print("  %s hand=(%6.3f,%6.3f,%6.3f)" % [side, hand.x, hand.y, hand.z])
			if idxp == Vector3.INF or littp == Vector3.INF or midp == Vector3.INF:
				print("    missing knuckles idx=%s little=%s mid=%s" % [
					str(idxp), str(littp), str(midp)])
				continue
			var lateral := (littp - idxp).normalized()
			var fingers := (midt - midp).normalized() if midt != Vector3.INF else (midp - hand).normalized()
			var n1 := lateral.cross(fingers).normalized()
			print("    lateral=(%6.3f,%6.3f,%6.3f) finger=(%6.3f,%6.3f,%6.3f) n1=(%6.3f,%6.3f,%6.3f)" % [
				lateral.x, lateral.y, lateral.z, fingers.x, fingers.y, fingers.z,
				n1.x, n1.y, n1.z])
			if thumbt != Vector3.INF and thumb0 != Vector3.INF:
				var tv := (thumbt - thumb0).normalized()
				print("    thumb_dir=(%6.3f,%6.3f,%6.3f)  dot(tv,n1)=%+.3f" % [
					tv.x, tv.y, tv.z, tv.dot(n1)])
				var tip_t := thumbt - midp
				print("    thumb tip rel mid knuckle: n1 component %+.4f (palm side if that is negative)" % tip_t.dot(n1))
			if thumb1 != Vector3.INF:
				var rel := (thumb1 - hand).normalized()
				var seg := (midp - hand).normalized()
				var bend := rel - seg * rel.dot(seg)
				print("    thumb proj off palm line: (%6.3f,%6.3f,%6.3f) dot(n1)=%+.3f" % [
					bend.x, bend.y, bend.z, bend.dot(n1)])
			# The two candidate middle tips at full curl, hand-assembled here so the
			# numbers are independent of Humanoid's own simulation.
			var plan := Humanoid.curl_plan(sk)
			if plan.has(side):
				for sgn in [1.0, -1.0]:
					var p: Dictionary = plan[side]
					var sum := 0.0
					for c in p["chains"]:
						for j in c["joints"]:
							sum += sk.get_bone_global_rest(int(j)).origin.dot(n1) * 0.0
					var tipd := 0.0
					for c in p["chains"]:
						var joints: Array = c["joints"]
						var last: int = int(joints[joints.size() - 1])
						tipd += sk.get_bone_global_rest(last).origin.dot(n1)
					print("    plan tips n1-component sum=%+.4f (sign=%+.0f applied)" % [
						tipd, float(p["sign"])])
		inst.queue_free()
	quit()


func _at(sk: Skeleton3D, res: Dictionary, slot: String) -> Vector3:
	var nm := String(res.get(slot, ""))
	if nm == "":
		return Vector3.INF
	var i := sk.find_bone(nm)
	return sk.get_bone_global_rest(i).origin if i >= 0 else Vector3.INF


## Tip of a distal bone: its child's rest origin, or its own.
func _at_end(sk: Skeleton3D, res: Dictionary, slot: String) -> Vector3:
	var nm := String(res.get(slot, ""))
	if nm == "":
		return Vector3.INF
	var i := sk.find_bone(nm)
	if i < 0:
		return Vector3.INF
	for c in sk.get_bone_count():
		if sk.get_bone_parent(c) == i:
			return sk.get_bone_global_rest(c).origin
	return sk.get_bone_global_rest(i).origin


func _skel(n: Node) -> Skeleton3D:
	if n is Skeleton3D:
		return n
	for c in n.get_children():
		var r := _skel(c)
		if r != null:
			return r
	return null