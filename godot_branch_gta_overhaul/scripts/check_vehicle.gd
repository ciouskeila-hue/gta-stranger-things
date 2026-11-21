extends SceneTree
## Does the sedan GLB actually replace the two-box placeholder?
##
## The change in vehicle.gd is a fallback swap: if the GLB loads, the box body
## is never built, and _wheels stays empty so _spin_wheels does nothing. Those
## are exactly the things that can silently regress, so assert them directly
## against a real instanced Vehicle rather than trusting the code path.

const ART := "res://assets/vehicles/sedan.glb"


func _initialize() -> void:
	# A Dictionary, not two ints: GDScript lambdas capture primitives by value,
	# so `passes += 1` inside the closure updated a copy and the run reported
	# OK 0/0 however many failures there were.
	var tally: Dictionary = {"pass": 0, "fail": 0}

	var ok = func(name: String, cond: bool, detail: String = "") -> void:
		if cond:
			tally["pass"] += 1
			print("PASS ", name, " ", detail)
		else:
			tally["fail"] += 1
			print("FAIL ", name, " ", detail)

	ok.call("art_exists", ResourceLoader.exists(ART), ART)

	var VehicleScript := preload("res://scripts/vehicle.gd")
	var v: CharacterBody3D = VehicleScript.new()
	root.add_child(v)
	await process_frame
	await process_frame

	# Count what actually got attached.
	var meshes: Array = _collect(v)
	var wheels: int = v.get("_wheels").size() if v.get("_wheels") != null else -2

	ok.call("has_mesh_instances", meshes.size() > 0, "n=%d" % meshes.size())
	# The box fallback adds exactly 2 body meshes plus 8 wheel/hub meshes; the
	# GLB adds its own wheel meshes, so the discriminator is the wheel list.
	ok.call("wheels_not_built_by_script", wheels == 0,
		"_wheels=%d (0 means the GLB's own wheels are in use)" % wheels)

	var aabb: AABB = AABB()
	var first := true
	for mi: MeshInstance3D in meshes:
		var b: AABB = mi.global_transform * mi.get_aabb()
		if first:
			aabb = b
			first = false
		else:
			aabb = aabb.merge(b)
	ok.call("silhouette_is_car_sized",
		aabb.size.z > 4.0 and aabb.size.z < 5.6 and aabb.size.x > 1.7 and aabb.size.x < 2.6,
		"%.2f x %.2f x %.2f" % [aabb.size.x, aabb.size.y, aabb.size.z])

	# Grounding: the model's lowest point must sit at the node origin, or the
	# car floats or sinks. Measured RELATIVE to the body's own position: with no
	# floor under it the CharacterBody3D falls for these frames, so the absolute
	# y is the drop, not the model's offset.
	var rel_low: float = aabb.position.y - v.global_position.y
	ok.call("grounded", absf(rel_low) < 0.06, "model lowest y=%.3f" % rel_low)

	# Paint must have been recoloured, not left at the GLB default.
	var painted := 0
	var body_colour = Color(0.72, 0.16, 0.15)
	for mi: MeshInstance3D in meshes:
		for s in mi.mesh.get_surface_count():
			var m = mi.get_surface_override_material(s)
			if m is BaseMaterial3D and (m as BaseMaterial3D).albedo_color.is_equal_approx(body_colour):
				painted += 1
	ok.call("paint_recoloured", painted > 0, "surfaces=%d" % painted)

	var fails: int = tally["fail"]
	print("\nVEHICLE RESULT: %s %d/%d" % [
		"OK" if fails == 0 else "FAIL", tally["pass"], tally["pass"] + fails])
	quit(0 if fails == 0 else 1)


func _collect(n: Node) -> Array:
	var out: Array = []
	if n is MeshInstance3D:
		out.append(n)
	for c in n.get_children():
		out.append_array(_collect(c))
	return out