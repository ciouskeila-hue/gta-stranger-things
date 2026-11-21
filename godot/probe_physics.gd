extends SceneTree
## Which 3D physics backend is this build actually running, and what else does it
## offer? Godot 4.4+ ships Jolt as a built-in module, but "built in" and "enabled"
## are different things and the project setting is easy to get wrong: an unknown
## engine name silently falls back to the default rather than erroring.

func _initialize() -> void:
	print("=== current ===")
	var cur: Variant = ProjectSettings.get_setting("physics/3d/physics_engine", "?")
	print("physics/3d/physics_engine = %s" % str(cur))
	for k in ["physics/3d/solver/solver_iterations",
			"physics/3d/solver/default_contact_bias",
			"physics/3d/solver/contact_max_allowed_penetration",
			"physics/common/physics_ticks_per_second",
			"physics/common/max_physics_steps_per_frame",
			"physics/3d/default_gravity",
			"physics/3d/sleep_threshold_linear",
			"physics/3d/sleep_threshold_angular"]:
		print("  %-52s = %s" % [k, str(ProjectSettings.get_setting(k, "<unset>"))])

	print("=== engine options seen in this build ===")
	# The editable hint for that setting is where the engine names live. Dump every
	# property whose hint string mentions Dynamics or Jolt.
	for p in ProjectSettings.get_property_list():
		var nm := String(p.get("name", ""))
		if nm.begins_with("physics/3d/"):
			var hint := String(p.get("hint_string", ""))
			if hint != "" and (hint.contains("Jolt") or hint.contains("GodotPhysics")):
				print("  %s  hint=%s  default=%s" % [nm, hint,
					str(ProjectSettings.get_setting(nm, "<unset>"))])

	print("=== runtime server ===")
	var ps_c: Variant = PhysicsServer3D
	print("  PhysicsServer3D class = %s" % str(ps_c))
	# Jolt reports itself through the engine's own API check.
	print("  has_method('set_default_solver_iterations') = %s" % str(
		(ps_c as Object).call("has_method", "set_default_solver_iterations")))
	print("=== world ===")
	var w: World3D = get_root().get_world_3d()
	print("  world space = %s" % str(w.direct_space_state.get_class()))
	# Rigid body in a Jolt world reports real CCD support; in GodotPhysics the
	# solver settings above are the ones that matter.
	var rb := RigidBody3D.new()
	get_root().add_child(rb)
	print("  rigid body in tree = %s" % str(rb.is_inside_tree()))
	rb.queue_free()
	quit()