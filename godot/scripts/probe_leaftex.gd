extends SceneTree
## Report what the tree materials actually resolve to at runtime.
##
## The crown render shows the foliage as scattered dark shards on a bare branch,
## and the embedded foliage atlas is PNG colortype 2 - RGB with no alpha channel.
## Two different faults produce that look and they need opposite fixes:
##   * the texture really has no alpha, so the scissor cuts nothing and every
##     card draws its black background opaquely, or
##   * the alpha exists but the cut is tuned so high that only the densest
##     pixels survive.
## This prints the sampled alpha range of every leaf texture as Godot loaded it.

const DIR := "res://assets/trees"


func _initialize() -> void:
	for nm in ["fir_tree", "tree_broad"]:
		var ps: PackedScene = load(DIR.path_join(nm + ".glb"))
		var inst := ps.instantiate()
		root.add_child(inst)
		await process_frame
		var stack: Array[Node] = [inst]
		while not stack.is_empty():
			var cur: Node = stack.pop_back()
			if cur is MeshInstance3D and (cur as MeshInstance3D).mesh != null:
				var m: Mesh = (cur as MeshInstance3D).mesh
				for si in m.get_surface_count():
					var mat := m.surface_get_material(si)
					if not (mat is StandardMaterial3D):
						continue
					var sm := mat as StandardMaterial3D
					var tex := sm.albedo_texture
					var info := "none"
					if tex != null:
						var img: Image = tex.get_image()
						if img != null:
							var fmt := img.get_format()
							var has_a := Image.new().create(
									img.get_width(), img.get_height(), false,
									Image.FORMAT_RGBA8) == null and false
							# The reliable test: how many channels does the
							# stored format advertise.
							var chans := 3
							match fmt:
								Image.FORMAT_L8, Image.FORMAT_R8:
									chans = 1
								Image.FORMAT_LA8, Image.FORMAT_RG8:
									chans = 2
								Image.FORMAT_RGB8:
									chans = 3
								Image.FORMAT_RGBA8, Image.FORMAT_RGBA4444, \
								Image.FORMAT_RGBAF:
									chans = 4
								Image.FORMAT_DXT1, Image.FORMAT_DXT3, \
								Image.FORMAT_DXT5, Image.FORMAT_BPTC_RGBA:
									chans = 4
								_:
									chans = 3
							# Sample alpha directly from an RGBA8 copy.
							var rgba := Image.new()
							rgba.copy_from(img)
							if rgba.get_format() != Image.FORMAT_RGBA8:
								rgba.convert(Image.FORMAT_RGBA8)
							var amin := 255
							var amax := 0
							var below := 0
							var total := 0
							for y in range(0, rgba.get_height(), 4):
								for x in range(0, rgba.get_width(), 4):
									var a := int(rgba.get_pixel(x, y).a8)
									amin = mini(amin, a)
									amax = maxi(amax, a)
									if a < 32:
										below += 1
									total += 1
							info = "fmt=%d chans=%d %dx%d path=%s alpha %d..%d, %.0f%% below 32" % [
								fmt, chans, img.get_width(), img.get_height(),
								tex.resource_path, amin, amax,
								100.0 * float(below) / maxf(1.0, float(total))]
						else:
							info = "texture without image"
					print("%s / %s: tr=%d cut=%.2f  %s" % [nm,
							sm.resource_name, sm.transparency,
							sm.alpha_scissor_threshold, info])
			for ch in cur.get_children():
				stack.append(ch)
		inst.queue_free()
		await process_frame
	quit(0)