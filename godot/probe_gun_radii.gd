extends SceneTree
## The hand books place the PALM CENTRE on the bore axis. A 3 cm-thick fore-end
## then has the palm buried in its middle and the fingers climbing back out
## through the wood — which is exactly what the close-ups show.
##
## To place the palm on the SURFACE the rig needs the gun's actual radius at the
## two points it holds. Measure it from the art: for every mesh part whose centre
## lies near a given station along the bore, the half-extent perpendicular to the
## bore. Report both the trigger/grip station and the fore-end station.

const GUNS := ["shotgun", "rifle", "revolver", "pistol"]
const STATIONS := {"grip": 0.18, "fore": 0.40}


func _initialize() -> void:
	await process_frame
	for gid in GUNS:
		var w := Weapon.new()
		get_root().add_child(w)
		if not w.DEFS.has(String(gid)):
			w.queue_free()
			continue
		w.equip(String(gid))
		if w.model == null:
			w.queue_free()
			continue
		print("=== %s ===" % gid)
		# Parts in the weapon's own frame (origin at the receiver, +Z forward
		# before the PI yaw that `equip()` applies).
		var parts: Array = []
		var stack: Array = [w.model]
		while not stack.is_empty():
			var n: Node = stack.pop_back()
			if n is MeshInstance3D and (n as MeshInstance3D).mesh != null:
				var mi := n as MeshInstance3D
				var a: AABB = mi.get_aabb()
				var xf := _to_root(mi, w.model)
				parts.append({"name": String(mi.name), "aabb": xf * a})
			for c in n.get_children():
				stack.append(c)
		# The bore runs along the model's Z. "Forward" in model space is -Z after
		# the PI yaw, so a station at +s along the weapon's own +Z is at model z=+s
		# BEFORE the yaw, i.e. behind the receiver. Use the magnitude only: what we
		# need is thickness, and it is the same either way.
		for k in STATIONS.keys():
			var s: float = float(STATIONS[k])
			var rmax := 0.0
			var who := ""
			var hit := 0
			for p in parts:
				var a: AABB = p["aabb"]
				var cz := a.position.z + a.size.z * 0.5
				# Part overlaps the station slab.
				var lo := a.position.z
				var hi := a.position.z + a.size.z
				if s < lo - 0.06 or s > hi + 0.06:
					continue
				hit += 1
				var r := maxf(a.size.x, a.size.y) * 0.5
				if r > rmax:
					rmax = r
					who = String(p["name"])
			print("  %-5s station z=%.2f -> %d parts, half-extent=%.4f m (%s)" % [
				k, s, hit, rmax, who])
		w.queue_free()
		await process_frame
	quit()


func _to_root(n: Node3D, root: Node3D) -> Transform3D:
	var xf := Transform3D.IDENTITY
	var cur: Node = n
	while cur != null and cur != root:
		if cur is Node3D:
			xf = (cur as Node3D).transform * xf
		cur = cur.get_parent()
	return xf