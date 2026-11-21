extends SceneTree
func _initialize():
    var c = load("res://assets/people/carla.glb").instantiate()
    print("Carla inst:", c)
    var stack = [c]
    while not stack.is_empty():
        var n = stack.pop_back()
        if n is MeshInstance3D:
            print("MeshInstance:", n.name, "surfaces:", n.mesh.get_surface_count())
            for si in n.mesh.get_surface_count():
                var mat = n.mesh.surface_get_material(si)
                print("  surf ", si, " mat:", mat)
                if mat is StandardMaterial3D:
                    print("    albedo_color:", mat.albedo_color, "albedo_texture:", mat.albedo_texture)
        for ch in n.get_children():
            stack.append(ch)
    quit()
