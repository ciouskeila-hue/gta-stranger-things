extends SceneTree
## Prints every animation name in a GLB's own animation list, grouped by file.
## Reads the GLB JSON chunk directly — an importer is not needed and the
## animations survive untouched, which is the point: this asks the asset what it
## has, not what Godot made of it.
##
##   MISSION is unused here; paths come from an env var so the probe can point at
##   any download directory without copying files into the project.
##
##   $env:GLB_DIR = 'C:\path\to\glbs'; & $g --path <proj> --headless -s probe_glb_anims.gd

const MAX_NAMES := 400


func _initialize() -> void:
	var dir := OS.get_environment("GLB_DIR")
	if dir == "":
		print("FAIL: GLB_DIR not set")
		quit()
		return
	var entries: Array = []
	var d := DirAccess.open(dir)
	if d == null:
		print("FAIL: cannot open %s" % dir)
		quit()
		return
	d.list_dir_begin()
	var n := d.get_next()
	while n != "":
		if not d.current_is_dir() and n.to_lower().ends_with(".glb"):
			entries.append(n)
		n = d.get_next()
	d.list_dir_end()
	entries.sort()
	var grand := 0
	var seen := {}
	for f in entries:
		var names := _anims(dir.path_join(String(f)))
		if names.is_empty():
			print("== %s  (no animations / unreadable)" % f)
			continue
		grand += names.size()
		for nm in names:
			seen[nm] = true
		print("== %s  count=%d" % [f, names.size()])
		var shown := 0
		for nm in names:
			print("   %s" % nm)
			shown += 1
			if shown >= MAX_NAMES:
				break
	print("TOTAL files=%d  animations=%d  unique=%d" % [entries.size(), grand, seen.size()])
	quit()


func _anims(path: String) -> Array:
	var f := FileAccess.open(path, FileAccess.READ)
	if f == null:
		return []
	var magic := f.get_32()
	var ver := f.get_32()
	var total := f.get_32()
	if magic != 0x46546C67 or ver != 2:
		return []
	var clen := f.get_32()
	var ctype := f.get_32()
	if ctype != 0x4E4F534A:
		return []
	var json := f.get_buffer(clen).get_string_from_utf8()
	f.close()
	var doc = JSON.parse_string(json)
	if typeof(doc) != TYPE_DICTIONARY:
		return []
	var out: Array = []
	for a in (doc as Dictionary).get("animations", []):
		out.append(String((a as Dictionary).get("name", "?")))
	return out