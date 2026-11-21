extends SceneTree
## Why does the hero render as a black silhouette?
##
## Every frame shows the character as a black shape with white shoes — no
## fabric, no shading on the jacket. That can be one of three things: the GLB's
## materials are genuinely near-black, the textures failed to import, or the
## materials are unshaded/emissive-black. This prints each surface's albedo
## colour, whether it has an albedo texture, and roughness/metallic, so the
## answer is read off the resource rather than guessed from the picture.

const PATHS := {
	"mike": "res://assets/people/mike_real.glb",
	"hopper": "res://assets/people/eric.glb",
	"eleven": "res://assets/people/claudia.glb",
	"carla": "res://assets/people/carla.glb",
}


func _initialize() -> void:
	for key in PATHS.keys():
		var p: String = PATHS[key]
		if not ResourceLoader.exists(p):
			print("%-8s MISSING %s" % [key, p])
			continue
		var ps: PackedScene = load(p) as PackedScene
		if ps == null:
			print("%-8s not a PackedScene %s" % [key, p])
			continue
		var inst: Node = ps.instantiate()
		var parts: Array[MeshInstance3D] = []
		if inst is MeshInstance3D:
			parts.append(inst as MeshInstance3D)
		for c in inst.find_children("*", "MeshInstance3D", true, false):
			parts.append(c as MeshInstance3D)
		print("=== %s  (%d mesh instances)" % [key, parts.size()])
		for mi in parts:
			if mi.mesh == null:
				continue
			for s in mi.mesh.get_surface_count():
				var mat: Material = mi.mesh.surface_get_material(s)
				var bm: BaseMaterial3D = mat as BaseMaterial3D
				if bm == null:
					print("   surface %d: %s" % [s, "no BaseMaterial3D" if mat else "NULL"])
					continue
				var tex := "none"
				if bm.albedo_texture != null:
					tex = bm.albedo_texture.resource_path
					if tex == "":
						tex = "(embedded %dx%d)" % [bm.albedo_texture.get_width(),
							bm.albedo_texture.get_height()]
				print("   surface %2d  albedo (%.2f,%.2f,%.2f)  tex %s  rough %.2f  metal %.2f  shading %d  cull %d" % [
					s, bm.albedo_color.r, bm.albedo_color.g, bm.albedo_color.b, tex,
					bm.roughness, bm.metallic, bm.shading_mode, bm.cull_mode])
		inst.free()
	print("DONE")
	quit(0)