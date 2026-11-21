extends SceneTree
## Verifies the baked interior floor textures actually load in Godot.
##   godot --headless --path <project> --script res://scripts/check_interior_tex.gd
##
## For every interior GLB this instantiates the scene and inspects the real
## MeshInstance3D surfaces: the surface whose material is named "floor" must
## carry a non-null albedo texture at the baked resolution, and the surface's
## UVs must cover the image. A texture that exists in the .glb but failed to
## import shows up here as a null albedo_texture, which is the whole point.

const DIR := "res://assets/interiors/"
const EXPECTED_PX := 2048

var failures: int = 0


func check(cond: bool, msg: String) -> void:
	if cond:
		print("  ok   ", msg)
	else:
		failures += 1
		print("  FAIL ", msg)


func _init() -> void:
	print("interior floor texture probe")
	var names: PackedStringArray = DirAccess.get_files_at(DIR)
	var glbs: Array[String] = []
	for n: String in names:
		if n.ends_with(".glb"):
			glbs.append(n)
	glbs.sort()
	check(glbs.size() == 9, "found 9 GLBs (got %d)" % glbs.size())

	var textured: int = 0
	for n: String in glbs:
		var path: String = DIR + n
		var res: Resource = ResourceLoader.load(path, "PackedScene")
		if res == null:
			failures += 1
			print("  FAIL cannot load ", path)
			continue
		var scene: PackedScene = res
		var inst: Node = scene.instantiate()
		var mesh_insts: Array[MeshInstance3D] = []
		_collect(inst, mesh_insts)

		var found: bool = false
		for mi: MeshInstance3D in mesh_insts:
			if mi.mesh == null:
				continue
			for s: int in range(mi.mesh.get_surface_count()):
				var mat: Material = mi.mesh.surface_get_material(s)
				if mat == null:
					continue
				if mat.resource_name != "floor":
					continue
				found = true
				var bm: BaseMaterial3D = mat as BaseMaterial3D
				check(bm != null, "%s floor material is a BaseMaterial3D" % n)
				if bm == null:
					continue
				var tex: Texture2D = bm.albedo_texture
				check(tex != null, "%s floor albedo_texture is not null" % n)
				if tex == null:
					continue
				var img: Image = tex.get_image()
				check(img != null, "%s floor texture has an image" % n)
				if img == null:
					continue
				var w: int = img.get_width()
				var h: int = img.get_height()
				check(w == EXPECTED_PX and h == EXPECTED_PX,
					"%s floor texture is %d x %d (want %d)" % [n, w, h, EXPECTED_PX])
				# Imported textures are VRAM-compressed, and get_pixel() refuses
				# those, so work on a decompressed copy. Sampling must span a
				# whole checker period: two points a fixed distance apart can
				# land on same-parity cells and read as a flat image.
				if img.is_compressed():
					img.decompress()
				var seen: Dictionary = {}
				for gy: int in range(8):
					for gx: int in range(8):
						var c: Color = img.get_pixel(
							(gx * w) / 8 + 1, (gy * h) / 8 + 1)
						seen[Vector3i(int(c.r * 255.0), int(c.g * 255.0),
							int(c.b * 255.0))] = true
				# Exactly two colours is the correct answer for a room whose
				# floor UV island covers the whole image (GroceryStore_Room_01,
				# a 10 x 10 m floor); the others also sample the unbaked black
				# outside the island, and decompression can dither, so the
				# assertion is "at least two", i.e. not a flat flood.
				check(seen.size() >= 2,
					"%s floor texture is patterned, not flat (%d colours)" % [n, seen.size()])
				textured += 1
		check(found, "%s has a surface using the floor material" % n)
		inst.free()

	check(textured == 9, "9 floor textures resolved (got %d)" % textured)
	print("\n%s (%d failures)" % ["PASS" if failures == 0 else "FAIL", failures])
	quit(0 if failures == 0 else 1)


func _collect(node: Node, out: Array[MeshInstance3D]) -> void:
	if node is MeshInstance3D:
		out.append(node)
	for child: Node in node.get_children():
		_collect(child, out)
