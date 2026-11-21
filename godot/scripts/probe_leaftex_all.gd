extends SceneTree
## Report, for all twelve forest species, the leaf texture EXACTLY as the engine
## loaded it: resource path, image format, channel count, alpha min/max and the
## fraction of texels below the scissor. If alpha is absent in engine but present
## in the GLB, the importer is dropping it; if alpha is present, the fault is in
## the material path.

const DIR := "res://assets/trees"
const NAMES := ["pine_tall", "fir_medium", "pine_sapling", "fir_sapling",
		"oak_large", "oak_medium", "oak_young", "elm_medium",
		"shrub_bush", "shrub_small", "shrub_groundcover", "stump"]


func _initialize() -> void:
	for nm in NAMES:
		var ps: PackedScene = load(DIR.path_join(nm + ".glb"))
		if ps == null:
			print("%-18s LOAD FAILED" % nm)
			continue
		var inst := ps.instantiate()
		root.add_child(inst)
		await process_frame
		for n in inst.find_children("*", "MeshInstance3D", true, false):
			var mi := n as MeshInstance3D
			if mi.mesh == null:
				continue
			for si in mi.mesh.get_surface_count():
				var sm := mi.mesh.surface_get_material(si) as StandardMaterial3D
				if sm == null or sm.albedo_texture == null:
					continue
				var tex := sm.albedo_texture
				if not tex.resource_path.contains("foliage"):
					continue
				var img: Image = tex.get_image()
				var fmt := "no-img"
				var amin := -1
				var amax := -1
				var below := 0.0
				var total := 0
				if img:
					fmt = "fmt%d %dx%d mip%d" % [img.get_format(), img.get_width(),
							img.get_height(), img.get_mipmap_count()]
					var rgba := Image.new()
					rgba.copy_from(img)
					if rgba.get_format() != Image.FORMAT_RGBA8:
						rgba.convert(Image.FORMAT_RGBA8)
					var c := 0
					for y in range(0, rgba.get_height(), 4):
						for x in range(0, rgba.get_width(), 4):
							var a := int(rgba.get_pixel(x, y).a8)
							if amin < 0 or a < amin:
								amin = a
							if a > amax:
								amax = a
							if a < 16:
								c += 1
							total += 1
					below = 100.0 * float(c) / maxf(1.0, float(total))
				print("%-18s path=%-46s tr=%d cut=%.2f %s alpha %d..%d clear=%.0f%%"
						% [nm, tex.resource_path, sm.transparency,
							sm.alpha_scissor_threshold, fmt, amin, amax, below])
		inst.queue_free()
		await process_frame
	print("DONE")
	quit(0)