extends SceneTree
## Global rest geometry, and the arm/leg chains rig.gd derives from it.
##
## The weight probe showed each model's vertices sit where they should at rest, so
## the deformation is produced by the pose the rig writes. `_place_arm` and the
## gait both compute their IK lengths from `get_bone_global_rest()`. This prints
## those numbers, and then the pose rig.gd actually produces for one idle frame —
## so a chain length or an axis convention that is off by a sign shows up as a
## number instead of a stretched sail in a render.
##
##   & $g --path <proj> -s probe_rest_geo.gd

const MODELS := {
	"mike": "res://assets/people/mike_fixed.glb",
	"hopper": "res://assets/people/eric.glb",
	"eleven": "res://assets/people/claudia.glb",
	"carla": "res://assets/people/carla.glb",
}
const PROJ := ["hip", "spine_01", "spine_03", "neck", "head",
	"shoulder_l", "upperarm_l", "lowerarm_l", "hand_l",
	"shoulder_r", "upperarm_r", "lowerarm_r", "hand_r",
	"upperleg_l", "lowerleg_l", "foot_l",
	"upperleg_r", "lowerleg_r", "foot_r"]


func _initialize() -> void:
	await _run()
	quit()


func _run() -> void:
	for id in MODELS:
		var path := String(MODELS[id])
		var ps := load(path) as PackedScene
		if ps == null:
			continue
		var holder := Node3D.new()
		holder.transform = Transform3D(Basis(), Vector3(0, 0, 0))
		get_root().add_child(holder)
		var inst: Node3D = ps.instantiate()
		holder.add_child(inst)
		var sk := _skel(inst)
		if sk == null:
			holder.queue_free()
			continue
		print("=== %s  bones=%d" % [id, sk.get_bone_count()])
		var m := Humanoid.project_map(sk)
		var g := {}
		for n in PROJ:
			var real := String(m.get(n, n))
			var i: int = sk.find_bone(real)
			if i < 0:
				continue
			g[n] = sk.get_bone_global_rest(i).origin
		for n in PROJ:
			if not g.has(n):
				print("  %-12s -- absent" % n)
				continue
			var p: Vector3 = g[n]
			print("  %-12s glob=(%6.3f,%6.3f,%6.3f)" % [n, p.x, p.y, p.z])
		# Chain lengths exactly as _solve_limbs computes them.
		for side in ["l", "r"]:
			var ua := "upperarm_" + String(side)
			var la := "lowerarm_" + String(side)
			var hd := "hand_" + String(side)
			if g.has(ua) and g.has(hd):
				var u: Vector3 = g[ua]
				var e: Vector3 = g[hd]
				var ll := 0.0
				if g.has(la):
					ll = (e - g[la] as Vector3).length()
				print("  ARM %s  ua=%.4f la=%.4f span=%.4f  dir=%s" % [
					side, (g[la] as Vector3).distance_to(u) if g.has(la) else -1.0,
					ll, (e - u).length(), str((e - u).normalized())])
			var up := "upperleg_" + String(side)
			var lo := "lowerleg_" + String(side)
			var ft := "foot_" + String(side)
			if g.has(up) and g.has(ft):
				var r: Vector3 = g[up]
				var a: Vector3 = g[ft]
				print("  LEG %s  thigh=%.4f shin=%.4f leg=%.4f dx=%.4f dy=%.4f" % [
					side, (g[lo] as Vector3).distance_to(r) if g.has(lo) else -1.0,
					(a - g[lo] as Vector3).length() if g.has(lo) else -1.0,
					(a - r).length(), a.x - r.x, a.y - r.y])
		holder.queue_free()
	quit()


func _skel(n: Node) -> Skeleton3D:
	if n is Skeleton3D:
		return n
	for c in n.get_children():
		var r := _skel(c)
		if r != null:
			return r
	return null