extends SceneTree
## Where is each rig's FACE, in its own local frame?
##
## The cutscene face fill has to aim at the mouth, not the crown and not the
## chest. `Rig.head_position()` returns the head BONE's origin, and where that
## sits inside the skull is a property of the model, not a constant: on some
## rigs it is the neck joint (below the eyes), on others it is higher. Rather
## than guess an offset, this measures the real numbers off the shipped rigs:
## the head bone, the synthesized/imported jaw hinge, the neck, and the mesh's
## own bounding box.
##
## Headless (nothing is drawn).

const IDS := ["mike", "hopper", "eleven", "carla"]


func _initialize() -> void:
	var holder := Node3D.new()
	get_root().add_child(holder)
	for id in IDS:
		var r := Rig.new()
		holder.add_child(r)
		if not r.build(id):
			print("%s: BUILD FAILED" % id)
			continue
		var hp: Vector3 = r.call("head_position") - r.global_position
		var neck: Vector3 = r.origin.get("neck", Vector3.ZERO)
		var head: Vector3 = r.origin.get("head", Vector3.ZERO)
		var jaw: Vector3 = r.origin.get("jaw", Vector3.ZERO)
		var lip := 0.0
		if r.origin.has("jaw") and r.along.has("jaw"):
			lip = jaw.y
		var top := 0.0
		var mi := r.call("_find_mesh_instance", r.model) as MeshInstance3D
		if mi != null and mi.mesh != null:
			var bb := mi.get_aabb()
			top = bb.position.y + bb.size.y
		print("%s height=%.3f | head_rest=(%.3f,%.3f,%.3f) neck=(%.3f,%.3f,%.3f) jaw=(%.3f,%.3f,%.3f) mesh_top=%.3f" % [
			id, r.height, head.x, head.y, head.z, neck.x, neck.y, neck.z,
			jaw.x, jaw.y, jaw.z, top])
		print("     head_position(local)=(%.3f,%.3f,%.3f)  head_bone_above_neck=%.3f  crown_above_head=%.3f  jaw_above_neck=%.3f" % [
			hp.x, hp.y, hp.z, head.y - neck.y, top - head.y, jaw.y - neck.y])
		r.queue_free()
		await process_frame
	quit(0)
