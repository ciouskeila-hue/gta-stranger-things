extends SceneTree
## Which bones does the GLB leave POSED, as opposed to at their rest pose?
##
## A glTF file can carry node poses that differ from the skeleton's rest. Godot
## exposes both: `get_bone_pose` (what the file set) and `get_bone_rest` (the bind
## pose). Any code that writes an identity rotation — finger curl, a reset, a
## carried descendant — silently snaps those bones back to REST. If a model is
## exported in A-pose but posed down in the file, that one line throws its arms
## out to the side.
##
## Also prints the finger plan's actual joint names, because a plan that reaches
## an ARM bone would move the whole arm when the fingers curl.
##
##   & $g --path <proj> -s probe_rest_vs_pose.gd

const MODELS := {
	"mike_fixed": "res://assets/people/mike_fixed.glb",
	"mike_real": "res://assets/people/mike_real.glb",
	"mike_og": "res://assets/people/mike.glb",
	"hopper": "res://assets/people/eric.glb",
	"eleven": "res://assets/people/claudia.glb",
	"carla": "res://assets/people/carla.glb",
}


func _initialize() -> void:
	await _run()
	quit()


func _run() -> void:
	for id in MODELS:
		_dump(String(id), String(MODELS[id]))
	quit()


func _dump(id: String, path: String) -> void:
	if not ResourceLoader.exists(path):
		print("%s MISSING" % id)
		return
	var ps := load(path) as PackedScene
	if ps == null:
		print("%s will not load" % id)
		return
	var inst: Node3D = ps.instantiate()
	get_root().add_child(inst)
	var sk := _skel(inst)
	if sk == null:
		print("%s no skeleton" % id)
		inst.queue_free()
		return
	print("=== %s  bones=%d" % [id, sk.get_bone_count()])
	var posed := 0
	for i in sk.get_bone_count():
		var p := sk.get_bone_pose(i)
		var r := sk.get_bone_rest(i)
		var q := (p.basis.get_rotation_quaternion()
			* r.basis.get_rotation_quaternion().inverse())
		if q.w < 0.0:
			q = Quaternion(-q.x, -q.y, -q.z, -q.w)
		var deg := rad_to_deg(2.0 * acos(clampf(q.w, -1.0, 1.0)))
		var dp := p.origin.distance_to(r.origin)
		if deg > 3.0 or dp > 0.01:
			posed += 1
			print("  POSED %-24s rot %6.1f deg  pos %.3f m  (pose.o=%s)" % [
				sk.get_bone_name(i), deg, dp, str(p.origin)])
	print("  %d/%d bones loaded in a pose different from rest" % [
		posed, sk.get_bone_count()])
	var plan := Humanoid.curl_plan(sk)
	for side in plan.keys():
		var p: Dictionary = plan[side]
		var names: Array = []
		for c in p["chains"]:
			for j in c["joints"]:
				names.append(sk.get_bone_name(int(j)))
		print("  CURL %s: %s" % [String(side), ", ".join(names)])
	inst.queue_free()


func _skel(n: Node) -> Skeleton3D:
	if n is Skeleton3D:
		return n
	for c in n.get_children():
		var r := _skel(c)
		if r != null:
			return r
	return null