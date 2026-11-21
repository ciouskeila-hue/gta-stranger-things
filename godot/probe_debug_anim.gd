extends SceneTree

const OUT_DIR := "res://shots/gta_overhaul"

func _initialize() -> void:
	print("Starting test...")
	var rig_script = load("res://scripts/rig.gd") as GDScript
	var mike_rig = rig_script.new()
	mike_rig.build("mike")
	get_root().add_child(mike_rig)
	print("Built mike")
	mike_rig.animate(0.016, 0.0, false)
	print("Animated mike idle")
	mike_rig.animate(0.016, 4.2, false)
	print("Animated mike run")
	
	var nancy_rig = rig_script.new()
	nancy_rig.build("nancy")
	get_root().add_child(nancy_rig)
	print("Built nancy")
	nancy_rig.equip_outfit("jk_sailor", "female")
	print("Equipped jk_sailor")
	nancy_rig.animate(0.016, 0.0, false)
	print("Animated nancy")
	quit()
