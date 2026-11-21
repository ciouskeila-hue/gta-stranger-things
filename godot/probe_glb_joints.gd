extends SceneTree
## Prints the skin joints of a GLB, so the retarget plan can be checked against
## the project's Humanoid alias table without importing anything.
##
##   $env:GLB_FILE = 'C:\path\to\file.glb'; & $g --path <proj> --headless -s probe_glb_joints.gd

func _initialize() -> void:
	var path := OS.get_environment("GLB_FILE")
	if path == "":
		print("FAIL: GLB_FILE not set")
		quit()
		return
	var f := FileAccess.open(path, FileAccess.READ)
	if f == null:
		print("FAIL open %s" % path)
		quit()
		return
	var magic := f.get_32()
	if magic != 0x46546C67:
		print("FAIL not glb")
		quit()
		return
	f.get_32()
	f.get_32()
	var clen := f.get_32()
	f.get_32()
	var doc = JSON.parse_string(f.get_buffer(clen).get_string_from_utf8())
	f.close()
	if typeof(doc) != TYPE_DICTIONARY:
		print("FAIL json")
		quit()
		return
	var nodes: Array = (doc as Dictionary).get("nodes", [])
	var accessors: Array = (doc as Dictionary).get("accessors", [])
	print("file=%s  nodes=%d  skins=%d  animations=%d" % [
		path.get_file(), nodes.size(), (doc as Dictionary).get("skins", []).size(),
		(doc as Dictionary).get("animations", []).size()])
	for s in (doc as Dictionary).get("skins", []):
		var sk: Dictionary = s
		var joints: Array = sk.get("joints", [])
		print("skin joints=%d" % joints.size())
		var names: Array = []
		for j in joints:
			var idx := int(j)
			if idx >= 0 and idx < nodes.size():
				names.append(String((nodes[idx] as Dictionary).get("name", "?")))
		print("  " + ", ".join(PackedStringArray(names)))
	# Animation channel-count sanity: how many bones each clip actually drives.
	for a in (doc as Dictionary).get("animations", []):
		var an: Dictionary = a
		var chans: Array = an.get("channels", [])
		if String(an.get("name", "")) in ["Idle_A", "Walking_A", "A_TPose", "Idle_Loop", "Idle_Talking_Loop"]:
			print("anim %-20s channels=%d samplers=%d" % [String(an.get("name", "")), chans.size(), (an.get("samplers", []) as Array).size()])
	quit()