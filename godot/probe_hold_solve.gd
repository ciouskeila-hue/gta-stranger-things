extends SceneTree
## Solve a two-handed carry pose per rig and gun.
##
## The left hand never reached a fore-end: a long gun was placed 0.49 m in front
## of the RIGHT shoulder and its fore-end is another 0.40 m further along the
## barrel, which is 0.85 m from the LEFT shoulder — nearly twice that arm. The
## fix is not to stretch the arm, it is to place the gun where a person holds it:
## pulled back near the chest, angled across the body, with the LEFT WRIST short
## of the fore-end by the length of the hand.
##
## This search finds the carry pose that is closest to a natural one while both
## wrists stay inside their arm's reach.

const GUNS := {"shotgun": 0.40, "rifle": 0.34}


func _initialize() -> void:
	for id in ["mike", "hopper", "eleven", "carla"]:
		var r := Rig.new()
		get_root().add_child(r)
		r.build(id)
		var rg: Dictionary = r.arm_geo.get("r", {})
		var lg: Dictionary = r.arm_geo.get("l", {})
		if rg.is_empty() or lg.is_empty():
			print("%s: no arm geometry" % id)
			r.queue_free()
			continue
		var sh_r: Vector3 = rg["root"]
		var sh_l: Vector3 = lg["root"]
		var reach_r: float = float(rg["len"])
		var reach_l: float = float(lg["len"])
		# Wrist-to-grip distance: the hand bone origin is the wrist, the palms
		# contact a little further on.
		var hand_r := _hand_len(r, "r")
		var hand_l := _hand_len(r, "l")
		print("=== %s  sh_r=%s reach_r=%.3f  sh_l=%s reach_l=%.3f  hand=%.3f" % [
			id, str(sh_r.snapped(Vector3.ONE * 0.001)), reach_r,
			str(sh_l.snapped(Vector3.ONE * 0.001)), reach_l, hand_r])
		for gid in GUNS.keys():
			var fg: float = float(GUNS[gid]) * (r.height / 1.80)
			var best := _solve(sh_r, reach_r, sh_l, reach_l, hand_r, hand_l, fg)
			print("    %-8s fg=%.3f -> base=%s yaw=%.1fdeg  r=%.3f/%.3f l=%.3f/%.3f %s" % [
				gid, fg,
				str((best["base"] as Vector3).snapped(Vector3.ONE * 0.001)),
				rad_to_deg(float(best["yaw"])),
				float(best["dr"]), reach_r * 0.92,
				float(best["dl"]), reach_l * 0.92,
				"TWO-HANDED" if bool(best["ok"]) else "ONE-HANDED"])
		r.queue_free()
	quit()


func _hand_len(r: Rig, side: String) -> float:
	var w := "hand_" + side
	if not r.origin.has(w):
		return 0.09
	# Middle knuckle if it exists, else a reasonable default.
	var m := "middle_01_" + side
	if r.origin.has(m):
		var d: Vector3 = (r.origin[m] as Vector3) - (r.origin[w] as Vector3)
		if d.length() > 0.01:
			return d.length()
	return 0.09


## Grid search over the gun's base position and yaw. Cost prefers a carry that is
## close to the body and low, which is how a pump shotgun is actually held.
func _solve(sh_r: Vector3, reach_r: float, sh_l: Vector3, reach_l: float,
		hand_r: float, hand_l: float, fg: float) -> Dictionary:
	var best := {"ok": false, "dr": 99.0, "dl": 99.0, "base": Vector3.ZERO, "yaw": 0.0}
	var best_cost := INF
	var lim_r := reach_r * 0.92
	var lim_l := reach_l * 0.92
	# Preferred carry: just outside the right chest, slightly below the shoulder,
	# about a third of an arm forward.
	var want := sh_r + Vector3(-0.10, -0.06, 0.30)
	for yi in range(-30, 46, 3):
		var yaw := deg_to_rad(float(yi))
		var aim := Basis(Vector3.UP, yaw) * Vector3(0, 0, 1)
		for xi in range(-6, 7):
			for zi in range(2, 13):
				for yi2 in range(-4, 3):
					var base := sh_r + Vector3(-0.03 * float(xi), 0.02 * float(yi2), 0.045 * float(zi))
					var dr := (base - sh_r).length()
					if dr > lim_r:
						continue
					# Left wrist sits short of the fore-end by the left hand's length.
					var fw := base + aim * (fg - hand_l)
					var dl := (fw - sh_l).length()
					if dl > lim_l:
						continue
					var cost := (base - want).length_squared() + absf(yaw) * 0.02 \
						+ maxf(0.0, 0.30 - base.z) * 0.5
					# Prefer the gun a bit off to the right of centre so it does not
					# sit inside the chest, but not far.
					cost += maxf(0.0, -0.22 - base.x + sh_r.x) * 0.4
					if cost < best_cost:
						best_cost = cost
						best = {"ok": true, "dr": dr, "dl": dl, "base": base, "yaw": yaw}
	return best