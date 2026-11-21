extends SceneTree
## Pure geometry check for the two-handed carry: no awaits, no viewport, so it
## runs under --headless and cannot hang on frame_post_draw.

const WEAPONS := ["revolver", "shotgun", "rifle"]


func _initialize() -> void:
	for id in ["mike", "hopper", "eleven", "carla"]:
		var r := Rig.new()
		get_root().add_child(r)
		r.build(id)
		var rg: Dictionary = r.arm_geo.get("r", {})
		var lg: Dictionary = r.arm_geo.get("l", {})
		print("=== %s  h=%.3f  rreach=%.3f  lreach=%.3f" % [
			id, r.height, float(rg.get("len", 0.0)), float(lg.get("len", 0.0))])
		for wid in WEAPONS:
			var w := Weapon.new()
			get_root().add_child(w)
			w.equip(wid)
			var chest: float = (rg.get("root", Vector3.ZERO) as Vector3).y
			w.place(r, chest, 0.0, r.height / 1.80)
			var dr := (w.grip_point - (rg["root"] as Vector3)).length()
			var dl := -1.0
			var ok := "ONE-HAND"
			if w.fore_point != Vector3.ZERO:
				dl = (w.fore_point - (lg["root"] as Vector3)).length()
				ok = "TWO-HAND"
			print("    %-8s base=%s  r=%.3f/%.3f  fore=%s l=%.3f/%.3f  %s" % [
				wid, str(w.grip_point.snapped(Vector3.ONE * 0.001)),
				dr, float(rg.get("len", 0.0)) * 0.94,
				str(w.fore_point.snapped(Vector3.ONE * 0.001)), dl,
				float(lg.get("len", 0.0)) * 0.94, ok])
			w.queue_free()
		r.queue_free()
	quit()