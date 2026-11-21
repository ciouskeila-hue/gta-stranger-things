extends SceneTree
## The carry render reads as a mannequin: both arms dead straight, elbows locked.
## rig.gd's own comment warns about exactly this ("a left arm solved to its last
## millimetre locks the elbow dead straight"), so measure it rather than trust it.
##
## Elbow angle = the angle at the elbow between the upper arm and the forearm.
## 180 degrees is a locked-straight arm; a person carrying a long gun holds both
## arms at roughly 110-150 degrees.

const GUNS := ["shotgun", "rifle", "revolver"]


func _initialize() -> void:
	await process_frame
	for id in ["hopper", "eleven", "carla", "mike"]:
		for gid in GUNS:
			var r := Rig.new()
			get_root().add_child(r)
			r.build(String(id))
			var w := Weapon.new()
			get_root().add_child(w)
			w.equip(String(gid))
			var chest: float = (r.arm_geo["r"] as Dictionary)["root"].y
			r.hold_on = true
			r._hold_blend = 1.0
			for i in 30:
				r.animate(1.0 / 60.0, 0.0, false)
				w.place(r, chest, 0.0, r.height / 1.80)
				r.hold_r = w.grip_point
				r.hold_l = w.fore_point
				r.hold_roll = w.aim_dir
				await process_frame
			var out: Array = []
			for side in ["l", "r"]:
				var g: Dictionary = r.arm_geo.get(side, {})
				if g.is_empty():
					continue
				var sh_i := r.bone_index("upperarm_" + side)
				var el_i := r.bone_index("lowerarm_" + side)
				var wr_i := r.bone_index("hand_" + side)
				if sh_i < 0 or el_i < 0 or wr_i < 0:
					continue
				var sh: Vector3 = r.skel.get_bone_global_pose(sh_i).origin
				var el: Vector3 = r.skel.get_bone_global_pose(el_i).origin
				var wr: Vector3 = r.skel.get_bone_global_pose(wr_i).origin
				var a := (sh - el)
				var b := (wr - el)
				var deg := rad_to_deg(a.angle_to(b))
				# 180 = straight. Distance from the shoulder to the wrist relative to
				# the full arm length says the same thing from the other side.
				var full: float = float(g["ua"]) + float(g["la"])
				var ext := sh.distance_to(wr) / maxf(full, 1e-4)
				out.append("%s elbow=%.1f deg  extension=%.0f%%" % [side, deg, ext * 100.0])
			print("%-8s %-9s %s" % [id, gid, "   ".join(out)])
			w.queue_free()
			r.queue_free()
			await process_frame
	quit()