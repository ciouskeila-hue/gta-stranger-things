extends SceneTree

func _initialize() -> void:
	print("--- PROBE NANCY GLB LOADING ---")
	var glb_path := "res://assets/people/nancy.glb"
	var scene = load(glb_path) as PackedScene
	if scene == null:
		print("FAIL: Could not load nancy.glb")
		quit(1)
		return
	var inst = scene.instantiate()
	print("Instantiated root:", inst.name, "children:", inst.get_child_count())
	for c in inst.get_children():
		print("  child: ", c.name, " (", c.get_class(), ")")
		if c is Skeleton3D:
			print("    Skeleton bone count: ", c.get_bone_count())
			for i in range(mini(8, c.get_bone_count())):
				print("      bone ", i, ": ", c.get_bone_name(i))
	
	print("--- TEST WITH RIG BUILDER ---")
	var rig_script = load("res://scripts/rig.gd") as GDScript
	var rig = rig_script.new()
	var ok = rig.build("nancy")
	print("Rig build nancy result: ", ok)
	if ok:
		var skel = rig._find_skeleton(rig)
		print("Rig skeleton found: ", skel != null)
		if skel:
			print("Rig bone count: ", skel.get_bone_count())
			print("Pelvis bone idx: ", skel.find_bone("pelvis"))
			print("Upperarm L idx: ", skel.find_bone("upperarm_l"))
		rig.animate(0.016, 2.0, false)
		print("Rig animated successfully!")
	quit(0)