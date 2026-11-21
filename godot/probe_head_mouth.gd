extends SceneTree
## How far is the MOUTH below the head bone, per rig, in metres and in head-heights?
##
## The inset crops around the head bone and has to land on the mouth. It used a
## constant fraction of the projected head size, which framed a collar on one rig
## and a forehead on another — a sign the offset is not proportional to head size
## but to the two bones' actual separation.

const RIGS := ["mike", "eleven", "hopper", "carla"]

func _initialize() -> void:
	for id in RIGS:
		var rig := Rig.new()
		get_root().add_child(rig)
		if not rig.build(id, null):
			print("%-8s FAIL build" % id)
			rig.queue_free()
			continue
		var sk: Skeleton3D = rig.skel
		var hi: int = sk.find_bone(rig.model_bone("head"))
		var ji: int = sk.find_bone(rig.model_bone("jaw"))
		var h: float = rig.height
		if hi < 0 or ji < 0:
			print("%-8s head=%d jaw=%d" % [id, hi, ji])
			rig.queue_free()
			continue
		var head: Vector3 = sk.get_bone_global_rest(hi).origin
		var jaw: Vector3 = sk.get_bone_global_rest(ji).origin
		var dy := head.y - jaw.y
		print("%-8s height=%.3f  headY=%.3f jawY=%.3f  mouth %.3f m below head bone = %.2f %% of height" % [
			id, h, head.y, jaw.y, dy, 100.0 * dy / maxf(h, 0.01)])
		# the head's own vertical extent: crown to chin is not directly available,
		# so report the neck->head distance as the closest proxy the skeleton has
		var ni: int = sk.find_bone(rig.model_bone("neck"))
		if ni >= 0:
			var neck: Vector3 = sk.get_bone_global_rest(ni).origin
			print("         neck->head %.3f m" % head.distance_to(neck))
		rig.queue_free()
	quit()